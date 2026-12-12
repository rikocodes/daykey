// Packs the unpacked Electron app into Daykey' own installer.
//   node scripts/build-installer.mjs [unpackedDir] [outDir]
// Needs: electron-builder's 7za (downloaded on first build) and the C# compiler that ships with Windows.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const unpacked = path.resolve(process.argv[2] || path.join(root, 'release', 'win-unpacked'))
const outDir = path.resolve(process.argv[3] || path.join(root, 'release'))
// Tests build stand-in installers with versions of their own.
const version = process.argv[4] || pkg.version
const work = path.join(root, 'build', 'installer-tmp')

const fail = (msg) => { console.error('build-installer: ' + msg); process.exit(1) }
if (!fs.existsSync(path.join(unpacked, 'Daykey.exe'))) fail(`no Daykey.exe in ${unpacked}. Run electron-builder --win --dir first.`)

function find7za() {
  const cache = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'electron-builder', 'Cache')
  const hits = []
  const walk = (d, depth) => {
    if (depth > 4 || !fs.existsSync(d)) return
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name)
      if (e.isDirectory()) walk(p, depth + 1)
      else if (e.name === '7za.exe' && /x64/i.test(p)) hits.push(p)
    }
  }
  walk(cache, 0)
  return hits[0]
}
const seven = find7za()
if (!seven) fail('7za.exe not found in the electron-builder cache. Run npm run dist once so electron-builder downloads it.')

const fw = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319')
const csc = path.join(fw, 'csc.exe')
if (!fs.existsSync(csc)) fail('the .NET Framework C# compiler was not found at ' + csc)

// REUSE_PAYLOAD=1 keeps the last compressed app, for quick installer-only rebuilds.
const reuse = process.env.REUSE_PAYLOAD === '1' && fs.existsSync(path.join(work, 'payload.7z'))
if (!reuse) fs.rmSync(work, { recursive: true, force: true })
fs.mkdirSync(work, { recursive: true })
fs.mkdirSync(outDir, { recursive: true })

// What gets shipped: the app minus the WebGPU shader compiler, which Daykey never uses.
const SKIP = ['dxcompiler.dll']
let size = 0
const walkSize = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) walkSize(p)
    else if (!SKIP.includes(e.name)) size += fs.statSync(p).size
  }
}
walkSize(unpacked)

const payload = path.join(work, 'payload.7z')
if (!reuse) console.log('• compressing the app (LZMA2, this takes a minute)')
if (!reuse) execFileSync(seven, ['a', '-t7z', '-mx=9', '-md=128m', '-mfb=273', '-mqs=on', payload, '*', ...SKIP.map((s) => `-xr!${s}`), '-bso0', '-bsp0'], { cwd: unpacked, stdio: 'inherit' })
fs.copyFileSync(seven, path.join(work, '7za.exe'))
fs.writeFileSync(path.join(work, 'meta.txt'), `version=${version}\nsize=${size}\n`)

const refs = [
  path.join(fw, 'WPF', 'PresentationFramework.dll'),
  path.join(fw, 'WPF', 'PresentationCore.dll'),
  path.join(fw, 'WPF', 'WindowsBase.dll'),
  path.join(fw, 'System.Xaml.dll'),
  path.join(fw, 'System.dll'),
  path.join(fw, 'System.Core.dll'),
].map((r) => '/r:' + r)
const src = path.join(root, 'installer', 'Setup.cs')
const common = ['/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', `/win32icon:${path.join(root, 'build', 'icon.ico')}`, `/win32manifest:${path.join(root, 'installer', 'app.manifest')}`,
  `/resource:${path.join(root, 'installer', 'Window.xaml')},Window.xaml`, `/resource:${path.join(root, 'build', 'icon.ico')},icon.ico`, `/resource:${path.join(work, 'meta.txt')},meta.txt`, ...refs]

console.log('• building the uninstaller')
const uninstaller = path.join(work, 'uninstaller.exe')
execFileSync(csc, [...common, `/out:${uninstaller}`, src], { stdio: 'inherit' })

console.log('• building the installer')
const setup = path.join(outDir, `Daykey-Setup-${version}.exe`)
execFileSync(csc, [...common, `/resource:${payload},payload.7z`, `/resource:${path.join(work, '7za.exe')},7za.exe`, `/resource:${uninstaller},uninstaller.exe`, `/out:${setup}`, src], { stdio: 'inherit' })

const mb = (n) => (n / 1048576).toFixed(1) + ' MB'
console.log(`✓ ${path.relative(root, setup)}  ${mb(fs.statSync(setup).size)}  (app unpacks to ${mb(size)})`)
if (process.env.REUSE_PAYLOAD !== '1') fs.rmSync(work, { recursive: true, force: true })
