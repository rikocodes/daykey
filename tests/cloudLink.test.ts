import test from 'node:test'
import assert from 'node:assert'
import { parseCloudLink } from '../src/lib/cloudLink.ts'

const ID = '1AbC_dEf-GhIjKlMnOpQrStUvWxYz0123'

test('Google Drive files, folders and documents', () => {
  const cases: [string, string][] = [
    [`https://drive.google.com/file/d/${ID}/view?usp=sharing`, 'Google Drive file'],
    [`https://drive.google.com/open?id=${ID}`, 'Google Drive file'],
    [`https://drive.google.com/uc?export=download&id=${ID}`, 'Google Drive file'],
    [`https://drive.google.com/drive/folders/${ID}?usp=drive_link`, 'Google Drive folder'],
    [`https://drive.google.com/drive/u/1/folders/${ID}`, 'Google Drive folder'],
    [`https://docs.google.com/document/d/${ID}/edit#heading=h.1`, 'Google Doc'],
    [`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=0#gid=0`, 'Google Sheet'],
    [`https://docs.google.com/presentation/d/${ID}/edit`, 'Google Slides'],
    [`https://docs.google.com/document/u/0/d/${ID}/edit`, 'Google Doc'],
  ]
  for (const [url, label] of cases) assert.deepStrictEqual(parseCloudLink(url), { where: 'gdrive', ref: ID, url, label }, url)
})

test('MEGA files and folders, new and old style, with the key kept', () => {
  assert.deepStrictEqual(parseCloudLink('https://mega.nz/file/AbCdEf12#Some-Key_1'), { where: 'mega', ref: 'AbCdEf12', url: 'https://mega.nz/file/AbCdEf12#Some-Key_1', label: 'MEGA file' })
  assert.strictEqual(parseCloudLink('https://mega.nz/folder/AbCdEf12#Some-Key_1')?.label, 'MEGA folder')
  assert.strictEqual(parseCloudLink('https://mega.nz/#!AbCdEf12!Some-Key_1')?.ref, 'AbCdEf12')
  assert.strictEqual(parseCloudLink('https://mega.nz/#F!AbCdEf12!Some-Key_1')?.label, 'MEGA folder')
  assert.strictEqual(parseCloudLink('https://mega.co.nz/#!AbCdEf12!Some-Key_1')?.where, 'mega')
})

test('a link pasted without https, or with spaces around it', () => {
  assert.strictEqual(parseCloudLink(`  drive.google.com/file/d/${ID}/view `)?.url, `https://drive.google.com/file/d/${ID}/view`)
})

test('anything else is refused', () => {
  for (const s of [
    '', 'hello', 'https://example.com/file', `https://drive.google.com.evil.com/file/d/${ID}`, `https://evil.com/?u=https://drive.google.com/file/d/${ID}`,
    `http://drive.google.com/file/d/${ID}/view`, `javascript:alert("drive.google.com/file/d/${ID}")`, `file:///drive.google.com/file/d/${ID}`,
    `https://user@evil.com/file/d/${ID}`, `https://drive.google.com:8443/file/d/${ID}/view`, 'https://drive.google.com/drive/my-drive', 'https://mega.nz/', 'https://mega.nz/fm/AbCdEf12',
  ]) assert.strictEqual(parseCloudLink(s), null, s)
})
