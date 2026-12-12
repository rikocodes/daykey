// Build, test-start and sign a release:  npm run release  [-- --key <path to a .pem>]
// Puts three files in release/upload/ for you to attach to a GitHub release. Publishes nothing.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { buildManifest, signManifest } from './sign.mjs'
import { askHidden } from './passphrase.mjs'
import { smokeStart } from './smoke.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const { REPO, PUBLIC_KEYS } = require('../electron/update-config.cjs')
const { readManifest } = require('../electron/update-verify.cjs')
const { version } = require('../package.json')

try {
  if (!REPO) throw new Error('Set REPO in electron/update-config.cjs to your releases repository (owner/name).')
  if (PUBLIC_KEYS.length === 0) throw new Error('No keys yet. Run npm run release:key first.')
  const notesFile = path.join(root, 'releases', `${version}.md`)
  if (!fs.existsSync(notesFile)) throw new Error(`Write what changed in releases/${version}.md first.`)
  const keyArg = process.argv.indexOf('--key')
  const keyFile = keyArg > 0 ? process.argv[keyArg + 1] : path.join(os.homedir(), '.daykey', 'release-key.pem')
  const pem = fs.readFileSync(keyFile, 'utf8')

  execSync('npm run dist', { cwd: root, stdio: 'inherit' })
  console.log('• starting the built app once')
  await smokeStart(path.join(root, 'release', 'win-unpacked', 'Daykey.exe'))

  const installer = path.join(root, 'release', `Daykey-Setup-${version}.exe`)
  const bytes = buildManifest({ version, installer, notesFile, date: new Date().toISOString().slice(0, 10) })
  const signature = signManifest(bytes, pem, await askHidden('Key passphrase: '))
  // Checked exactly as an installed app will check it.
  readManifest(bytes, signature, PUBLIC_KEYS, '0.0.0')

  const upload = path.join(root, 'release', 'upload')
  fs.rmSync(upload, { recursive: true, force: true })
  fs.mkdirSync(upload, { recursive: true })
  fs.copyFileSync(installer, path.join(upload, path.basename(installer)))
  fs.writeFileSync(path.join(upload, 'latest.json'), bytes)
  fs.writeFileSync(path.join(upload, 'latest.json.sig'), signature + '\n')
  console.log(`
✓ release/upload/ is ready.
On github.com/${REPO}, create a release with the tag v${version}, attach all three files and publish it.`)
} catch (e) {
  console.error('release: ' + e.message)
  process.exit(1)
}
