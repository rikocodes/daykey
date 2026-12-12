// The data file. A file Daykey cannot understand is never replaced.
const fs = require('node:fs')
const path = require('node:path')

const FORMAT = 1

function classify(text) {
  let data
  try {
    data = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    return { status: 'unreadable' }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.version !== 'number') return { status: 'unreadable' }
  if (data.version > FORMAT) return { status: 'newer' }
  return data.version === FORMAT ? { status: 'ok', data } : { status: 'unreadable' }
}

/** { status: 'ok', data } | { status: 'missing' | 'unreadable' | 'newer' } */
async function readData(file) {
  let text
  try {
    text = await fs.promises.readFile(file, 'utf8')
  } catch (e) {
    return { status: e.code === 'ENOENT' ? 'missing' : 'unreadable' }
  }
  return classify(text)
}

// One write at a time: two at once would share the temporary file.
let queue = Promise.resolve()

function writeData(file, data) {
  const run = queue.then(async () => {
    const { status } = await readData(file)
    if (status === 'unreadable' || status === 'newer') throw new Error(`Not replacing a data file that is ${status}`)
    const tmp = file + '.tmp'
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(tmp, JSON.stringify(data), 'utf8')
    await fs.promises.rename(tmp, file)
    return true
  })
  queue = run.catch(() => {})
  return run
}

/** Resolves once every write asked for so far has finished. */
const idle = () => queue

const BACKUP = /^dailies-data\.before-.+\.json$/

/** Copy the data file aside before an update, keeping the newest few copies. */
async function backupData(file, version, keep = 3) {
  const dir = path.dirname(file)
  const copy = path.join(dir, `dailies-data.before-${version}.json`)
  try {
    await fs.promises.copyFile(file, copy)
  } catch (e) {
    if (e.code === 'ENOENT') return
    throw e
  }
  // Windows keeps the source's timestamp on a copy; the age that matters is when the copy was made.
  const now = new Date()
  await fs.promises.utimes(copy, now, now)
  const copies = await Promise.all(
    (await fs.promises.readdir(dir))
      .filter((f) => BACKUP.test(f))
      .map(async (f) => ({ f, at: (await fs.promises.stat(path.join(dir, f))).mtimeMs })),
  )
  copies.sort((a, b) => b.at - a.at)
  for (const { f } of copies.slice(keep)) await fs.promises.rm(path.join(dir, f), { force: true })
}

module.exports = { readData, writeData, backupData, idle }
