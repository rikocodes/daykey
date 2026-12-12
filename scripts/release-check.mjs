// After publishing: npm run release:check
// Asks GitHub for the three files exactly as an installed Daykey will, and says what is missing.
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { REPO } = require('../electron/update-config.cjs')
const { feedUrls } = require('../electron/update-verify.cjs')
const { version } = require('../package.json')

const urls = feedUrls(`https://github.com/${REPO}/releases`)
const file = `Daykey-Setup-${version}.exe`
const checks = [
  ['latest.json', urls.manifest],
  ['latest.json.sig', urls.signature],
  [`${file} under the tag v${version}`, urls.asset(version, file)],
]

let failed = false
for (const [name, url] of checks) {
  const res = await fetch(url, { method: 'HEAD', redirect: 'follow' }).catch(() => null)
  const ok = res?.ok
  failed ||= !ok
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `  (${res ? res.status : 'unreachable'}) ${url}`}`)
}
if (!failed) {
  const published = JSON.parse(await (await fetch(urls.manifest)).text()).version
  if (published !== version) {
    failed = true
    console.log(`✗ the latest release is ${published}, not ${version}`)
  }
}
console.log(failed ? `\nFix the release on github.com/${REPO}: tag v${version}, with all three files.` : `\nInstalled copies can update to ${version}.`)
process.exit(failed ? 1 : 0)
