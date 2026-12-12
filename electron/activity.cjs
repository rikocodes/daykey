/* Which file is open in a 3D app. A small PowerShell loop reads the foreground window every
   15 seconds and only ever prints something when it belongs to one of the apps below, so other
   window titles never reach Daykey. Windows only; nothing is sent anywhere. */
const { spawn } = require('node:child_process')

const APPS = String.raw`^(blender|maya|h(oudini.*|indie|escape|apprentice|master)|nuke[\d.]*|unrealeditor|ue4editor|unity|resolve|afterfx|3dsmax|cinema 4d|adobe substance 3d (painter|designer)|substance (3d )?(painter|designer)|zbrush|photoshop|toolbag|marmoset toolbag)$`

const script = (parent, seconds, apps) => `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Namespace Daykey -Name Win -UsingNamespace System.Text -MemberDefinition '
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint processId);
'
while (Get-Process -Id ${parent}) {
  $h = [Daykey.Win]::GetForegroundWindow()
  $owner = [uint32]0
  [void][Daykey.Win]::GetWindowThreadProcessId($h, [ref]$owner)
  $p = Get-Process -Id $owner
  if ($p -and $p.ProcessName -match '${apps}') {
    $title = New-Object System.Text.StringBuilder 512
    [void][Daykey.Win]::GetWindowText($h, $title, 512)
    if ($title.Length) { [Console]::Out.WriteLine((@{ app = $p.ProcessName; title = $title.ToString() } | ConvertTo-Json -Compress)) }
  }
  Start-Sleep -Seconds ${seconds}
}
`

let child = null

/** @param onSample called with { app, title, at }. @param isIdle true when nobody is at the keyboard. */
function start(onSample, isIdle) {
  if (child || process.platform !== 'win32') return !!child
  // Tests watch a stand-in app on a faster beat.
  const apps = process.env.DAILIES_TEST_APPS || APPS
  const seconds = Number(process.env.DAILIES_TEST_BEAT) || 15
  const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script(process.pid, seconds, apps)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
  child = proc
  let buffer = ''
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (d) => {
    buffer += d
    let nl
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (!line || isIdle()) continue
      try {
        const { app, title } = JSON.parse(line)
        if (typeof app === 'string' && typeof title === 'string') onSample({ app, title: title.slice(0, 300), at: Date.now() })
      } catch {
        /* a partial or unexpected line */
      }
    }
  })
  const gone = () => { if (child === proc) child = null }
  proc.on('exit', gone)
  proc.on('error', gone)
  return true
}

function stop() {
  child?.kill()
  child = null
}

module.exports = { start, stop }
