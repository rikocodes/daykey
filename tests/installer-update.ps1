# Installer update mode, rollback and recovery, against a stand-in app in a sandbox.
# Nothing here touches the real install, Start menu, desktop or Daykey registry entry.
#   powershell -ExecutionPolicy Bypass -File tests\installer-update.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $env:TEMP ('daykey-installer-test-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$box = Join-Path $work 'box'
$app = Join-Path $box 'LocalAppData\Programs\Daykey'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\DaykeySandbox'
$script:failed = 0
New-Item -ItemType Directory -Force $work | Out-Null

function Check($ok, $what) { if ($ok) { "  pass  $what" } else { "  FAIL  $what"; $script:failed++ } }

# --- a stand-in Daykey.exe whose behaviour a file beside it decides ---
$stub = Join-Path $work 'stub.cs'
@'
using System; using System.IO; using System.Linq; using System.Threading;
class P {
  static void Main(string[] args) {
    string here = AppDomain.CurrentDomain.BaseDirectory;
    string behave = File.ReadAllText(Path.Combine(here, "behave.txt")).Trim();
    if (behave == "crash") Environment.Exit(3);
    string arg = args.FirstOrDefault(a => a.StartsWith("--update-token="));
    if (behave == "ok" && arg != null) File.WriteAllText(Path.Combine(Path.GetTempPath(), "daykey-started-" + arg.Substring(15)), "ok");
    Thread.Sleep(120000);
  }
}
'@ | Set-Content -Encoding UTF8 $stub
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe = Join-Path $work 'Daykey.exe'
& $csc /nologo /target:winexe "/out:$exe" $stub | Out-Null

function Build($version, $behave) {
  $dir = Join-Path $work "payload-$version"
  New-Item -ItemType Directory -Force $dir | Out-Null
  Copy-Item $exe $dir
  Set-Content (Join-Path $dir 'behave.txt') $behave
  Set-Content (Join-Path $dir 'version.txt') $version
  & node (Join-Path $root 'scripts\build-installer.mjs') $dir (Join-Path $work 'out') $version | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "building $version failed" }
  Join-Path $work "out\Daykey-Setup-$version.exe"
}
'building installers'
$old = Build '1.0.0' 'ok'
$good = Build '1.1.0' 'ok'
$crash = Build '1.2.0' 'crash'
$hang = Build '1.3.0' 'hang'

$env:DAILIES_SETUP_SANDBOX = $box
$env:DAILIES_UPDATE_TIMEOUT = '6'

function Running { @(Get-Process Daykey -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($box, 'OrdinalIgnoreCase') }) }
function StopAll { Running | Stop-Process -Force; Start-Sleep -Milliseconds 600 }
function Version { if (Test-Path "$app\version.txt") { (Get-Content "$app\version.txt").Trim() } else { 'missing' } }
function Registered { (Get-ItemProperty $key -ErrorAction SilentlyContinue).DisplayVersion }
function Fresh {
  StopAll
  if (Test-Path $box) { Remove-Item -Recurse -Force -LiteralPath $box }
  if (Test-Path $key) { Remove-Item -Recurse -Force $key }
  New-Item -ItemType Directory -Force "$box\StartMenu", "$box\Desktop" | Out-Null
  $p = Start-Process $old '/S' -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "silent install failed: $($p.ExitCode)" }
}
# Runs an update and waits for it to say how it ended.
function Update($setup, $waitPid, $from = $work) {
  Remove-Item "$box\update-result.txt" -ErrorAction SilentlyContinue
  if (-not $waitPid) { $waitPid = 999999 }
  $p = Start-Process $setup "--update --wait-pid $waitPid" -WorkingDirectory $from -PassThru
  $null = $p.Handle
  for ($i = 0; $i -lt 200 -and -not (Test-Path "$box\update-result.txt") -and -not $p.HasExited; $i++) { Start-Sleep -Milliseconds 200 }
  Start-Sleep -Milliseconds 500
  $result = if (Test-Path "$box\update-result.txt") { (Get-Content "$box\update-result.txt" -Raw -Encoding UTF8).Trim() } else { 'no result' }
  @{ Process = $p; Result = $result }
}
function Done($u) { if (-not $u.Process.WaitForExit(5000)) { $u.Process.Kill() } }
function Press($u, $name) {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $A = [System.Windows.Automation.AutomationElement]
  $win = $A::RootElement.FindFirst('Children', (New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, $u.Process.Id)))
  if (-not $win) { return $false }
  $button = $win.FindFirst('Descendants', (New-Object System.Windows.Automation.PropertyCondition($A::NameProperty, $name)))
  if (-not $button) { return $false }
  $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  $true
}

# Starts an update and returns once the new files are in and the installer is waiting for them to open.
function StartUpdateAndWait($setup, $version) {
  Remove-Item "$box\update-result.txt" -ErrorAction SilentlyContinue
  $p = Start-Process $setup '--update --wait-pid 999999' -WorkingDirectory $work -PassThru
  $null = $p.Handle
  for ($i = 0; $i -lt 200 -and -not ((Version) -eq $version -and (Running).Count -ge 1); $i++) { Start-Sleep -Milliseconds 100 }
  $p
}
function NextResult {
  for ($i = 0; $i -lt 200 -and -not (Test-Path "$box\update-result.txt"); $i++) { Start-Sleep -Milliseconds 200 }
  Start-Sleep -Milliseconds 500
  if (Test-Path "$box\update-result.txt") { (Get-Content "$box\update-result.txt" -Raw -Encoding UTF8).Trim() } else { 'no result' }
}
# An update whose rollback fails because a file of the new version is held open.
function BlockedRollback {
  Fresh
  $p = StartUpdateAndWait $hang '1.3.0'
  $hold = [System.IO.File]::Open("$app\version.txt", 'Open', 'Read', 'Read')
  $result = NextResult
  $hold.Close()
  @{ Process = $p; Result = $result }
}

try {
  '1. update to a version that opens'
  Fresh
  $running = Start-Process "$app\Daykey.exe" -WorkingDirectory $app -PassThru
  $job = Start-Job { param($id) Start-Sleep -Seconds 2; Stop-Process -Id $id -Force } -ArgumentList $running.Id
  $u = Update $good $running.Id
  Check ($u.Result -eq 'ok') "result ok ($($u.Result))"
  Check ($u.Process.WaitForExit(8000) -and $u.Process.ExitCode -eq 0) 'installer closes itself with exit 0'
  Check ((Version) -eq '1.1.0' -and (Registered) -eq '1.1.0') "new files and registry ($(Version), $(Registered))"
  Check (-not (Test-Path "$app.previous")) '.previous is gone'
  Check ((Running).Count -eq 1) 'new version is running'
  Remove-Job $job -Force

  foreach ($case in @(@($crash, 'crashes'), @($hang, 'never reports started'))) {
    "2. update to a version that $($case[1])"
    Fresh
    $u = Update $case[0]
    Check ($u.Result -like 'failed*') "result failed ($($u.Result))"
    Check ((Version) -eq '1.0.0' -and (Registered) -eq '1.0.0') "old files and registry ($(Version), $(Registered))"
    Check (-not (Test-Path "$app.previous") -and -not (Test-Path "$app.failed")) 'no leftover folders'
    Check ((Running).Count -eq 0) 'the failed version is closed'
    Check (Press $u 'Open Daykey') 'Open Daykey button'
    Done $u
    Start-Sleep -Milliseconds 800
    Check ((Running).Count -eq 1) 'old version opens'
  }

  '3. desktop shortcut is left as it was'
  Fresh
  Remove-Item "$box\Desktop\Daykey.lnk"
  $u = Update $good; Done $u
  Check (-not (Test-Path "$box\Desktop\Daykey.lnk")) 'absent stays absent'
  Fresh
  $u = Update $good; Done $u
  Check (Test-Path "$box\Desktop\Daykey.lnk") 'present stays present'

  '4. files held open: old install untouched'
  Fresh
  $hold = [System.IO.File]::Open("$app\version.txt", 'Open', 'Read', 'Read')
  $u = Update $good
  Check ($u.Result -like 'failed*') "result failed ($($u.Result))"
  $hold.Close()
  Check ((Version) -eq '1.0.0' -and (Registered) -eq '1.0.0' -and (Test-Path "$app\Daykey.exe")) 'old install intact'
  $u.Process.Kill()

  '5. power lost mid-swap, then the next update fails'
  Fresh
  Rename-Item $app 'Daykey.previous'
  $u = Update $crash
  Check ((Version) -eq '1.0.0' -and (Test-Path "$app\Daykey.exe")) "a working install is back ($(Version))"
  $u.Process.Kill()

  '6. Daykey still open after the wait: not killed'
  Fresh
  $running = Start-Process "$app\Daykey.exe" -WorkingDirectory $app -PassThru
  $u = Update $good $running.Id
  Start-Sleep -Seconds 4
  Check (-not $running.HasExited) 'the open app is still running'
  Check ((Version) -eq '1.0.0') 'nothing was replaced'
  $u.Process.Kill()

  '8. started from inside the install folder, as Daykey itself would'
  Fresh
  $u = Update $good $null $app
  Check ($u.Result -eq 'ok') "result ok ($($u.Result))"
  Check ((Version) -eq '1.1.0') "new files ($(Version))"
  Done $u

  '9. installer killed while the new version was opening, then updated again'
  Fresh
  $p = StartUpdateAndWait $hang '1.3.0'
  $p.Kill(); StopAll
  $u = Update $crash
  Check ($u.Result -like 'failed*1.0.0*') "names the version that really worked ($($u.Result))"
  Check ((Version) -eq '1.0.0' -and (Registered) -eq '1.0.0') "the working version is back ($(Version), $(Registered))"
  Check (-not (Test-Path "$app.previous") -and -not (Test-Path "$app.pending")) 'no leftovers'
  $u.Process.Kill()

  '10. rollback blocked, then Try again'
  $u = BlockedRollback
  Check ($u.Result -like '*put back*') "rollback was blocked ($($u.Result))"
  Remove-Item "$box\update-result.txt"
  Check (Press $u 'Try again') 'Try again button'
  $again = NextResult
  Check ((Version) -eq '1.0.0' -and (Registered) -eq '1.0.0') "the working version is back ($(Version), $(Registered); $again)"
  Done $u

  '11. rollback blocked, then Open Daykey'
  $u = BlockedRollback
  Check (Press $u 'Open Daykey') 'Open Daykey button'
  Done $u
  Start-Sleep -Milliseconds 800
  Check ((Version) -eq '1.0.0' -and (Registered) -eq '1.0.0' -and (Running).Count -eq 1) "opens the working version ($(Version), $(Registered))"

  '7. plain silent install and uninstall'
  Fresh
  Check ((Version) -eq '1.0.0' -and (Test-Path "$box\Desktop\Daykey.lnk") -and (Test-Path "$box\StartMenu\Daykey.lnk")) 'silent install'
  $p = Start-Process $good '/S' -Wait -PassThru
  Check ($p.ExitCode -eq 0 -and (Version) -eq '1.1.0' -and -not (Test-Path "$app.previous")) 'silent upgrade'
  Start-Process "$app\Uninstall Daykey.exe" '--uninstall /S' -Wait
  Start-Sleep -Seconds 5
  Check (-not (Test-Path "$app\Daykey.exe") -and -not (Test-Path $key)) 'silent uninstall'
}
finally {
  StopAll
  if (Test-Path $key) { Remove-Item -Recurse -Force $key }
  Start-Sleep -Seconds 1
  Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue
}
if ($script:failed) { "$($script:failed) FAILED"; exit 1 } else { 'ALL PASSED'; exit 0 }
