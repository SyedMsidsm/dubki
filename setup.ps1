# Puts Dubki on your Desktop, from this folder. For people who got the code:
#   powershell -ExecutionPolicy Bypass -File setup.ps1
# The AI comes later, from the app itself: press "Get the AI" there.
$ErrorActionPreference = 'Stop'

$python = $null
try { $python = py -3.12 -c 'import sys; print(sys.executable)' } catch { }
if (-not $python) {
    Write-Host 'Install Python 3.12 first, open a new terminal, then run setup.ps1 again:'
    Write-Host '  winget install Python.Python.3.12'
    exit 1
}

$desktop = [Environment]::GetFolderPath('Desktop')
$link = Join-Path $desktop 'Dubki.lnk'
$first = Join-Path $desktop 'Maachis.lnk'   # the app's first name
if ((Test-Path $first) -and -not (Test-Path $link)) { Rename-Item $first 'Dubki.lnk' }
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = Join-Path (Split-Path $python) 'pythonw.exe'
$shortcut.Arguments = '"' + (Join-Path $PSScriptRoot 'laptop-app\maachis.pyw') + '"'
$shortcut.WorkingDirectory = Join-Path $PSScriptRoot 'laptop-app'
$shortcut.IconLocation = Join-Path $PSScriptRoot 'laptop-app\dubki.ico'
$shortcut.Description = 'Find any reel you saved'
$shortcut.Save()
Write-Host 'Ready. Open Dubki from your Desktop.'
