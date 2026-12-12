// Run once, by the owner:  npm run release:key
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createKeys, writePublicKeys, KEY_FILES } from './sign.mjs'
import { askHidden } from './passphrase.mjs'

const config = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'electron', 'update-config.cjs')
const dir = path.join(os.homedir(), '.daykey')

try {
  console.log('This creates the two keys that sign Daykey updates. The passphrase is not stored anywhere.')
  const first = await askHidden('Passphrase (12 characters or more): ')
  if (first !== (await askHidden('Type it again: '))) throw new Error('The two entries are different. Nothing was created.')
  writePublicKeys(config, createKeys(dir, first))
  console.log(`
Created ${KEY_FILES.join(' and ')} in ${dir}
The public keys are now in electron/update-config.cjs. Commit that file.

Move backup-key.pem off this computer (a USB stick or your password manager), then delete it here.
If both keys or the passphrase are lost, installed copies can never accept another update.`)
} catch (e) {
  console.error(e.message)
  process.exit(1)
}
