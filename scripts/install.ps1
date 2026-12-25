# ==============================================================================
# RP2350 Creator Studio — Comprehensive Windows Installer (PowerShell 5.1+ / 7+)
# Behavior:
#   - Pre-checks all required dependencies (Git, Python, C++ Build Tools, Node.js,
#     CMake, Ninja, ARM GCC, optional RISC-V GCC, Pico SDK 2.x, picotool)
#   - Skips any tool already installed and compatible
#   - Installs missing tools via winget (preferred) or Chocolatey (fallback)
#   - Refreshes PATH inside current session so verification works immediately
#   - Enforces a Readiness Gate BEFORE installing frontend & Express backend
#   - Writes complete timestamped trace log to .\logs\install-YYYYMMDD-HHMMSS.log
# ==============================================================================

[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$SkipSdk,
    [switch]$SkipPicotool,
    [switch]$SkipRiscv,
    [switch]$SkipBuild,
    [string]$SdkDir = $(if ($env:PICO_SDK_PATH) { $env:PICO_SDK_PATH } else { Join-Path $env:USERPROFILE 'pico-sdk' }),
    [string]$ToolsDir = (Join-Path $env:USERPROFILE 'pico-sdk-tools')
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
# Ensure TLS 1.2 for GitHub downloads on Windows PowerShell 5.1
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {}

$MinNodeMajor = 20
$MinCmakeVer  = [Version]'3.20.0'
$MinDiskMb    = 3072
$RequiredOk   = $true

$ScriptDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Resolve-Path (Join-Path $ScriptDir '..')).Path
$LogDir      = Join-Path $ProjectRoot 'logs'
if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}
$Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogFile   = Join-Path $LogDir "install-$Timestamp.log"

$Summary = New-Object System.Collections.Generic.List[object]
function Add-Summary([string]$Component, [string]$Status, [string]$Detail) {
    $Summary.Add([PSCustomObject]@{ Component = $Component; Status = $Status; Detail = $Detail })
}
function Add-ActionSummary([string]$Component, [string]$Detail) {
    $status = if ($DryRun) { 'DRY-RUN' } else { 'INSTALLED' }
    Add-Summary $Component $status $Detail
}

function Write-Log([string]$Level, [string]$Color, [string]$Message) {
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    $line = "$ts [$Level] $Message"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Host "[$Level] $Message" -ForegroundColor $Color
}

function Log-Info([string]$m)    { Write-Log 'INFO   ' 'Cyan'    $m }
function Log-Skip([string]$m)    { Write-Log 'SKIP   ' 'DarkCyan' $m }
function Log-Install([string]$m) { Write-Log 'INSTALL' 'Magenta' $m }
function Log-Ok([string]$m)      { Write-Log 'OK     ' 'Green'   $m }
function Log-Warn([string]$m)    { Write-Log 'WARN   ' 'Yellow'  $m }
function Log-Err([string]$m)     { Write-Log 'ERROR  ' 'Red'     $m }

function Log-Section([string]$Title) {
    Write-Host "`n=== $Title ===" -ForegroundColor White
    Add-Content -Path $LogFile -Value "`n=== $Title ===" -Encoding UTF8
}

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user    = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = @($machine, $user) -join ';'
}

function Add-UserPathEntry([string]$Dir) {
    if (-not $Dir -or -not (Test-Path $Dir)) { return }
    $normalized = $Dir.TrimEnd('\')
    $currentUserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not $currentUserPath) { $currentUserPath = '' }
    $entries = @($currentUserPath -split ';' | Where-Object { $_ -ne '' })
    $exists = $false
    foreach ($e in $entries) {
        if ($e.TrimEnd('\') -ieq $normalized) {
            $exists = $true
            break
        }
    }
    if (-not $exists) {
        $newPath = ($entries + $normalized) -join ';'
        [Environment]::SetEnvironmentVariable('Path', $newPath, 'User')
        Log-Ok "Added to User PATH: $normalized"
    }
    Update-SessionPath
}

$script:PicoSdkToolsRelease = $null
function Get-PicoSdkToolsRelease {
    if ($null -ne $script:PicoSdkToolsRelease) { return $script:PicoSdkToolsRelease }
    $headers = @{ 'User-Agent' = 'RP2350-Creator-Studio-Installer' }
    $apiUrl = 'https://api.github.com/repos/raspberrypi/pico-sdk-tools/releases/latest'
    Log-Info "Querying latest official release from raspberrypi/pico-sdk-tools..."
    $script:PicoSdkToolsRelease = Invoke-RestMethod -Uri $apiUrl -Headers $headers -TimeoutSec 20 -UseBasicParsing
    return $script:PicoSdkToolsRelease
}

function Install-PicoSdkToolZip {
    param(
        [string]$Label,
        [string]$AssetRegex,
        [string]$DestDir,
        [string[]]$ExeNames
    )
    if ($DryRun) {
        Log-Skip "[DRY-RUN] Would download & extract $Label ($AssetRegex) into $DestDir"
        return $null
    }
    $release = Get-PicoSdkToolsRelease
    $asset = $release.assets | Where-Object { $_.name -match $AssetRegex } | Select-Object -First 1
    if (-not $asset) {
        Log-Warn "No matching Windows asset ($AssetRegex) found in pico-sdk-tools release $($release.tag_name)."
        return $null
    }

    if (-not (Test-Path $ToolsDir)) {
        New-Item -ItemType Directory -Path $ToolsDir -Force | Out-Null
    }
    $sizeMb = [math]::Round(($asset.size / 1MB), 1)
    $zipPath = Join-Path $env:TEMP $asset.name
    Log-Install "Downloading $Label ($($asset.name), ${sizeMb} MB) from $($release.tag_name)..."

    $prevProgress = $ProgressPreference
    try {
        $ProgressPreference = 'SilentlyContinue'
        Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -Headers @{ 'User-Agent' = 'RP2350-Creator-Studio-Installer' } -UseBasicParsing -TimeoutSec 300
    } finally {
        $ProgressPreference = $prevProgress
    }

    if (Test-Path $DestDir) {
        Remove-Item -Path $DestDir -Recurse -Force
    }
    New-Item -ItemType Directory -Path $DestDir -Force | Out-Null

    Log-Install "Extracting $($asset.name) to $DestDir..."
    Expand-Archive -Path $zipPath -DestinationPath $DestDir -Force
    Remove-Item -Path $zipPath -Force -ErrorAction SilentlyContinue

    foreach ($candidate in $ExeNames) {
        $exeFile = Get-ChildItem -Path $DestDir -Filter $candidate -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($exeFile) {
            return $exeFile.FullName
        }
    }
    Log-Warn "Extracted $($asset.name) but could not locate $($ExeNames -join ' or ') inside $DestDir."
    return $null
}

function Test-Command([string]$Name) {
    return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

function Invoke-Logged {
    param(
        [string]$Description,
        [string]$FilePath,
        [string[]]$Arguments
    )
    Log-Info "Exec: $FilePath $($Arguments -join ' ')"
    if ($DryRun) {
        Log-Skip "[DRY-RUN] Would run: $Description"
        return $true
    }
    try {
        $prevPref = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        & $FilePath @Arguments *>> $LogFile
        $code = $LASTEXITCODE
        $ErrorActionPreference = $prevPref
        if ($code -ne 0) {
            Log-Err "$Description failed (exit code $code). See log: $LogFile"
            Get-Content -Path $LogFile -Tail 60 | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
            return $false
        }
        return $true
    } catch {
        $ErrorActionPreference = 'Stop'
        Log-Err "$Description threw exception: $($_.Exception.Message)"
        return $false
    }
}

$HasWinget = Test-Command 'winget'
$HasChoco  = Test-Command 'choco'

function Install-Package {
    param(
        [string]$Label,
        [string]$WingetId,
        [string]$ChocoId = ''
    )
    if ($DryRun) {
        Log-Skip "[DRY-RUN] Would install $Label ($WingetId)"
        return $true
    }
    if ($HasWinget -and $WingetId) {
        Log-Install "Installing $Label via winget ($WingetId)..."
        $ok = Invoke-Logged -Description "winget install $Label" -FilePath 'winget' -Arguments @(
            'install', '--id', $WingetId, '-e', '--source', 'winget',
            '--accept-package-agreements', '--accept-source-agreements', '--silent'
        )
        Update-SessionPath
        if ($ok) { return $true }
    }
    if ($HasChoco -and $ChocoId) {
        Log-Install "Fallback: installing $Label via Chocolatey ($ChocoId)..."
        $ok = Invoke-Logged -Description "choco install $Label" -FilePath 'choco' -Arguments @('install', $ChocoId, '-y', '--no-progress')
        Update-SessionPath
        if ($ok) { return $true }
    }
    Log-Warn "Could not automatically install $Label. Install manually: winget install -e --id $WingetId"
    return $false
}

# ----------------------------- Environment Checks -----------------------------
Log-Section 'RP2350 Creator Studio - Windows Installer'
$OsInfo = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
$OsName = if ($OsInfo) { "$($OsInfo.Caption) ($($OsInfo.Version))" } else { 'Windows' }
Log-Info "OS: $OsName | Arch: $env:PROCESSOR_ARCHITECTURE | PowerShell: $($PSVersionTable.PSVersion)"
Log-Info "Package Managers: winget=$HasWinget | choco=$HasChoco"
Log-Info "Project Root: $ProjectRoot | SDK Dir: $SdkDir"
Log-Info "Log File: $LogFile"
if ($DryRun) { Log-Warn 'Running in DRY-RUN mode — no changes will be made.' }

# Disk space check
$DriveLetter = (Split-Path -Qualifier $ProjectRoot).TrimEnd(':')
$Drive = Get-PSDrive -Name $DriveLetter -ErrorAction SilentlyContinue
if ($Drive -and $Drive.Free) {
    $FreeMb = [math]::Floor($Drive.Free / 1MB)
    if ($FreeMb -lt $MinDiskMb) {
        Log-Warn "Low disk space on ${DriveLetter}: ${FreeMb}MB free (recommended >= ${MinDiskMb}MB)"
        Add-Summary 'Disk Space' 'WARN' "${FreeMb}MB free"
    } else {
        Log-Ok "Disk space OK on ${DriveLetter}: ${FreeMb}MB free"
        Add-Summary 'Disk Space' 'OK' "${FreeMb}MB free"
    }
}

# Network sanity check
try {
    $null = Invoke-WebRequest -Uri 'https://registry.npmjs.org' -Method Head -TimeoutSec 6 -UseBasicParsing
    Log-Ok 'Network reachable (registry.npmjs.org)'
} catch {
    Log-Warn 'Could not confirm HTTPS access to registry.npmjs.org. Offline install may fail if npm cache is empty.'
}

# ----------------------------- 1. Core Host Tools -----------------------------
Log-Section '1. Core Host Tools (Git, Python 3, C++ Build Tools)'

if (Test-Command 'git') {
    $gv = (& git --version 2>$null | Select-Object -First 1)
    Log-Skip "Git already installed ($gv)"
    Add-Summary 'Git' 'SKIP' $gv
} else {
    if (Install-Package -Label 'Git for Windows' -WingetId 'Git.Git' -ChocoId 'git') {
        Log-Ok 'Git ready'
        Add-ActionSummary 'Git' 'Git.Git'
    } else {
        Add-Summary 'Git' 'WARN' 'not installed'
    }
}

if (Test-Command 'python') {
    $pv = (& python --version 2>&1 | Select-Object -First 1)
    Log-Skip "Python already installed ($pv)"
    Add-Summary 'Python 3' 'SKIP' $pv
} elseif (Test-Command 'python3') {
    $pv = (& python3 --version 2>&1 | Select-Object -First 1)
    Log-Skip "Python 3 already installed ($pv)"
    Add-Summary 'Python 3' 'SKIP' $pv
} else {
    if (Install-Package -Label 'Python 3.12' -WingetId 'Python.Python.3.12' -ChocoId 'python') {
        Log-Ok 'Python 3 ready'
        Add-ActionSummary 'Python 3' 'Python.Python.3.12'
    } else {
        Add-Summary 'Python 3' 'WARN' 'needed if compiling native addons'
    }
}

# Check VS C++ Build Tools (optional warning because better-sqlite3 ships prebuilds for Node LTS)
$VsWhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$HasMsvc = $false
if (Test-Path $VsWhere) {
    $vsOut = & $VsWhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
    if ($vsOut) { $HasMsvc = $true }
}
if ($HasMsvc) {
    Log-Skip 'Visual Studio C++ Build Tools already installed'
    Add-Summary 'VS C++ Tools' 'SKIP' 'detected'
} else {
    Log-Warn 'Visual Studio C++ Build Tools not detected. Prebuilt better-sqlite3 binaries usually work on Node 20/22 LTS; install Microsoft.VisualStudio.2022.BuildTools if native compilation is needed.'
    Add-Summary 'VS C++ Tools' 'WARN' 'optional unless rebuilding native addons'
}

# ----------------------------- 2. Node.js & npm -------------------------------
Log-Section '2. Node.js & npm Runtime'

$NeedNode = $false
if ((Test-Command 'node') -and (Test-Command 'npm')) {
    $NodeVerRaw = (& node -v).Trim().TrimStart('v')
    $NodeMajor  = [int]($NodeVerRaw.Split('.')[0])
    $NpmVer     = (& npm -v).Trim()
    if ($NodeMajor -ge $MinNodeMajor) {
        Log-Skip "Node.js v$NodeVerRaw & npm v$NpmVer meet requirement (>= v$MinNodeMajor)"
        Add-Summary 'Node.js' 'SKIP' "v$NodeVerRaw (npm $NpmVer)"
    } else {
        Log-Warn "Node.js v$NodeVerRaw is older than required v$MinNodeMajor; upgrading..."
        $NeedNode = $true
    }
} else {
    Log-Warn 'Node.js / npm not found'
    $NeedNode = $true
}

if ($NeedNode) {
    if (Install-Package -Label 'Node.js LTS' -WingetId 'OpenJS.NodeJS.LTS' -ChocoId 'nodejs-lts') {
        if (-not $DryRun -and (Test-Command 'node') -and (Test-Command 'npm')) {
            $nv = (& node -v).Trim().TrimStart('v')
            if ([int]($nv.Split('.')[0]) -ge $MinNodeMajor) {
                Log-Ok "Node.js v$nv & npm v$((& npm -v).Trim()) ready"
                Add-Summary 'Node.js' 'INSTALLED' "v$nv"
            } else {
                Log-Err "Installed Node.js v$nv is still < v$MinNodeMajor."
                Add-Summary 'Node.js' 'FAIL' "v$nv"
                $RequiredOk = $false
            }
        } elseif ($DryRun) {
            Add-Summary 'Node.js' 'DRY-RUN' 'OpenJS.NodeJS.LTS'
        } else {
            Log-Err 'Node.js installed but not yet visible in PATH. Please restart your terminal and re-run.'
            Add-Summary 'Node.js' 'FAIL' 'restart terminal for PATH'
            $RequiredOk = $false
        }
    } else {
        Log-Err 'Node.js LTS installation failed.'
        Add-Summary 'Node.js' 'FAIL' 'install failed'
        $RequiredOk = $false
    }
}

# ----------------------------- 3. CMake & Ninja -------------------------------
Log-Section '3. CMake & Ninja Build Generator'

$NeedCmake = $false
if (Test-Command 'cmake') {
    $cmakeLine = (& cmake --version | Select-Object -First 1)
    if ($cmakeLine -match '(\d+\.\d+\.\d+)') {
        $cmakeVer = [Version]$Matches[1]
        if ($cmakeVer -ge $MinCmakeVer) {
            Log-Skip "CMake $cmakeVer already installed (>= $MinCmakeVer)"
            Add-Summary 'CMake' 'SKIP' "v$cmakeVer"
        } else {
            Log-Warn "CMake $cmakeVer is older than $MinCmakeVer"
            $NeedCmake = $true
        }
    } else {
        Log-Skip "CMake present ($cmakeLine)"
        Add-Summary 'CMake' 'SKIP' $cmakeLine
    }
} else {
    Log-Warn 'CMake not found'
    $NeedCmake = $true
}

if ($NeedCmake) {
    if (Install-Package -Label 'CMake' -WingetId 'Kitware.CMake' -ChocoId 'cmake') {
        Add-ActionSummary 'CMake' 'Kitware.CMake'
    } else {
        Add-Summary 'CMake' 'WARN' 'not installed'
    }
}

if (Test-Command 'ninja') {
    $nv = (& ninja --version 2>$null | Select-Object -First 1)
    Log-Skip "Ninja $nv already installed"
    Add-Summary 'Ninja' 'SKIP' "v$nv"
} else {
    if (Install-Package -Label 'Ninja' -WingetId 'Ninja-build.Ninja' -ChocoId 'ninja') {
        Add-ActionSummary 'Ninja' 'Ninja-build.Ninja'
    } else {
        Add-Summary 'Ninja' 'WARN' 'not installed'
    }
}

# ----------------------------- 4. Embedded Compilers --------------------------
Log-Section '4. RP2350 Cross-Compilers (ARM Cortex-M33 & RISC-V Hazard3)'

if (Test-Command 'arm-none-eabi-gcc') {
    $av = (& arm-none-eabi-gcc -dumpversion 2>$null | Select-Object -First 1)
    Log-Skip "arm-none-eabi-gcc already installed (v$av)"
    Add-Summary 'ARM GCC' 'SKIP' "v$av"
} else {
    if (Install-Package -Label 'Arm GNU Toolchain' -WingetId 'Arm.GnuArmEmbeddedToolchain' -ChocoId 'gcc-arm-embedded') {
        Add-ActionSummary 'ARM GCC' 'Arm.GnuArmEmbeddedToolchain'
    } else {
        Log-Warn 'Firmware compilation requires arm-none-eabi-gcc.'
        Add-Summary 'ARM GCC' 'WARN' 'not installed'
    }
}

if ($SkipRiscv) {
    Log-Skip 'RISC-V Hazard3 toolchain skipped via -SkipRiscv'
    Add-Summary 'RISC-V GCC' 'SKIP' '-SkipRiscv'
} elseif (Test-Command 'riscv32-pico-elf-gcc') {
    $rv = (& riscv32-pico-elf-gcc -dumpversion 2>$null | Select-Object -First 1)
    Log-Skip "riscv32-pico-elf-gcc already installed (v$rv)"
    Add-Summary 'RISC-V GCC' 'SKIP' "v$rv (riscv32-pico-elf-gcc)"
} elseif (Test-Command 'riscv32-unknown-elf-gcc') {
    $rv = (& riscv32-unknown-elf-gcc -dumpversion 2>$null | Select-Object -First 1)
    Log-Skip "riscv32-unknown-elf-gcc already installed (v$rv)"
    Add-Summary 'RISC-V GCC' 'SKIP' "v$rv (riscv32-unknown-elf-gcc)"
} else {
    $rvCandidates = @('riscv32-pico-elf-gcc.exe', 'riscv32-unknown-elf-gcc.exe')
    $rvDest = Join-Path $ToolsDir 'riscv-toolchain'
    $existingRvPath = $null
    if (Test-Path $rvDest) {
        foreach ($cand in $rvCandidates) {
            $found = Get-ChildItem -Path $rvDest -Filter $cand -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($found) {
                $existingRvPath = $found.FullName
                break
            }
        }
    }

    try {
        $rvExePath = if ($existingRvPath) {
            Log-Skip "Found existing RISC-V toolchain at $existingRvPath"
            $existingRvPath
        } else {
            Install-PicoSdkToolZip -Label 'RISC-V Hazard3 Toolchain' -AssetRegex '^riscv-toolchain-.*-x64-win\.zip$' -DestDir $rvDest -ExeNames $rvCandidates
        }
        if ($rvExePath) {
            $rvBinDir = Split-Path -Parent $rvExePath
            $rvExeName = Split-Path -Leaf $rvExePath
            Add-UserPathEntry $rvBinDir
            $rv = (& $rvExePath -dumpversion 2>$null | Select-Object -First 1)
            Log-Ok "$rvExeName ready (v$rv @ $rvBinDir)"
            Add-ActionSummary 'RISC-V GCC' "v$rv ($rvBinDir)"
        } elseif ($DryRun) {
            Add-Summary 'RISC-V GCC' 'DRY-RUN' 'pico-sdk-tools riscv-toolchain'
        } else {
            Log-Warn 'Optional RISC-V Hazard3 GCC not installed (only required when targeting Hazard3 RISC-V mode).'
            Add-Summary 'RISC-V GCC' 'WARN' 'optional / download failed'
        }
    } catch {
        Log-Warn "Could not install RISC-V toolchain automatically: $($_.Exception.Message)"
        Add-Summary 'RISC-V GCC' 'WARN' 'optional / manual install'
    }
}

# ----------------------------- 5. Pico SDK 2.x --------------------------------
Log-Section '5. Raspberry Pi Pico SDK 2.x'

$SdkVersionFile = Join-Path $SdkDir 'pico_sdk_version.cmake'
if ($SkipSdk) {
    Log-Skip 'Pico SDK skipped via -SkipSdk'
    Add-Summary 'Pico SDK 2.x' 'SKIP' '-SkipSdk'
} elseif (Test-Path $SdkVersionFile) {
    $content = Get-Content -Path $SdkVersionFile -Raw
    $maj = if ($content -match 'set\(PICO_SDK_VERSION_MAJOR\s+(\d+)\)') { $Matches[1] } else { '' }
    $min = if ($content -match 'set\(PICO_SDK_VERSION_MINOR\s+(\d+)\)') { $Matches[1] } else { '' }
    $rev = if ($content -match 'set\(PICO_SDK_VERSION_REVISION\s+(\d+)\)') { $Matches[1] } else { '' }
    $sdkVer = if ($maj -ne '' -and $min -ne '' -and $rev -ne '') {
        "$maj.$min.$rev"
    } elseif ($content -match 'PICO_SDK_VERSION_STRING\s+"([0-9][^"]+)"') {
        $Matches[1]
    } else {
        'unknown'
    }
    Log-Skip "Pico SDK $sdkVer already exists at $SdkDir"
    if (-not $DryRun) {
        [Environment]::SetEnvironmentVariable('PICO_SDK_PATH', $SdkDir, 'User')
        $env:PICO_SDK_PATH = $SdkDir
        if (-not (Test-Path (Join-Path $SdkDir 'lib\tinyusb\src')) -and (Test-Command 'git')) {
            Invoke-Logged -Description 'pico-sdk tinyusb submodule' -FilePath 'git' -Arguments @('-C', $SdkDir, 'submodule', 'update', '--init', '--depth', '1', 'lib/tinyusb') | Out-Null
        }
    }
    Add-Summary 'Pico SDK 2.x' 'SKIP' "v$sdkVer ($SdkDir)"
} elseif (Test-Command 'git') {
    Log-Install "Cloning Raspberry Pi Pico SDK 2.x into $SdkDir..."
    if (Invoke-Logged -Description 'git clone pico-sdk' -FilePath 'git' -Arguments @('clone', '--depth', '1', '--branch', 'master', 'https://github.com/raspberrypi/pico-sdk.git', $SdkDir)) {
        Invoke-Logged -Description 'git submodule tinyusb' -FilePath 'git' -Arguments @('-C', $SdkDir, 'submodule', 'update', '--init', '--depth', '1', 'lib/tinyusb') | Out-Null
        if (-not $DryRun) {
            [Environment]::SetEnvironmentVariable('PICO_SDK_PATH', $SdkDir, 'User')
            $env:PICO_SDK_PATH = $SdkDir
        }
        Log-Ok "Pico SDK ready ($SdkDir)"
        Add-ActionSummary 'Pico SDK 2.x' $SdkDir
    } else {
        Add-Summary 'Pico SDK 2.x' 'WARN' 'clone failed'
    }
} else {
    Log-Warn 'Git is missing; cannot clone Pico SDK.'
    Add-Summary 'Pico SDK 2.x' 'WARN' 'git missing'
}

# ----------------------------- 6. picotool ------------------------------------
Log-Section '6. picotool USB Flasher'

if ($SkipPicotool) {
    Log-Skip 'picotool skipped via -SkipPicotool'
    Add-Summary 'picotool' 'SKIP' '-SkipPicotool'
} elseif (Test-Command 'picotool') {
    $ptv = (& picotool version 2>$null | Select-Object -First 1)
    Log-Skip "picotool already installed ($ptv)"
    Add-Summary 'picotool' 'SKIP' $ptv
} else {
    $ptDest = Join-Path $ToolsDir 'picotool'
    $existingPt = if (Test-Path $ptDest) {
        Get-ChildItem -Path $ptDest -Filter 'picotool.exe' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
    } else { $null }

    try {
        $ptExePath = if ($existingPt) {
            Log-Skip "Found existing picotool at $($existingPt.FullName)"
            $existingPt.FullName
        } else {
            Install-PicoSdkToolZip -Label 'picotool' -AssetRegex '^picotool-.*-x64-win\.zip$' -DestDir $ptDest -ExeNames @('picotool.exe')
        }
        if ($ptExePath) {
            $ptBinDir = Split-Path -Parent $ptExePath
            Add-UserPathEntry $ptBinDir
            if (Test-Path (Join-Path $ptBinDir 'picotoolConfig.cmake')) {
                [Environment]::SetEnvironmentVariable('picotool_DIR', $ptBinDir, 'User')
                $env:picotool_DIR = $ptBinDir
                Log-Ok "Set picotool_DIR=$ptBinDir"
            }
            $ptv = (& $ptExePath version 2>$null | Select-Object -First 1)
            Log-Ok "picotool ready ($ptv @ $ptBinDir)"
            Log-Info 'Note: On Windows, if picotool does not detect your Pico 2 in BOOTSEL mode, install the WinUSB driver for RP2350 Boot via Zadig (https://zadig.akeo.ie).'
            Add-ActionSummary 'picotool' "$ptv ($ptBinDir)"
        } elseif ($DryRun) {
            Add-Summary 'picotool' 'DRY-RUN' 'pico-sdk-tools picotool'
        } else {
            Log-Warn 'picotool not installed. You can still download .uf2 and drag-drop onto the RP2350 USB drive, or install manually from https://github.com/raspberrypi/pico-sdk-tools/releases.'
            Add-Summary 'picotool' 'WARN' 'download failed'
        }
    } catch {
        Log-Warn "Could not install picotool automatically: $($_.Exception.Message)"
        Add-Summary 'picotool' 'WARN' 'manual install needed'
    }
}

# ----------------------------- 6b. pioasm (pico-sdk-tools) --------------------
Log-Info 'Checking for prebuilt pioasm (avoids requiring a host C++ compiler during CMake builds)...'
$pioToolsDest = Join-Path $ToolsDir 'pico-sdk-tools'
$existingPioasm = Get-ChildItem -Path $ToolsDir -Filter 'pioasm.exe' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
$pathPioasm = if (Test-Command 'pioasm') { (Get-Command 'pioasm' -ErrorAction SilentlyContinue).Source } else { $null }

try {
    $pioasmExePath = if ($pathPioasm) {
        Log-Skip "pioasm already on PATH ($pathPioasm)"
        $pathPioasm
    } elseif ($existingPioasm) {
        Log-Skip "Found existing pioasm at $($existingPioasm.FullName)"
        $existingPioasm.FullName
    } else {
        Install-PicoSdkToolZip -Label 'pico-sdk-tools (pioasm)' -AssetRegex '^pico-sdk-tools-.*-x64-win\.zip$' -DestDir $pioToolsDest -ExeNames @('pioasm.exe')
    }

    if ($pioasmExePath) {
        $pioBinDir = Split-Path -Parent $pioasmExePath
        Add-UserPathEntry $pioBinDir

        $pioCfg = $null
        $searchRoots = @($pioBinDir, (Split-Path -Parent $pioBinDir), $pioToolsDest) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique
        foreach ($sr in $searchRoots) {
            $found = Get-ChildItem -Path $sr -Filter 'pioasmConfig.cmake' -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($found) { $pioCfg = $found.FullName; break }
        }
        if ($pioCfg) {
            $pioCfgDir = Split-Path -Parent $pioCfg
            [Environment]::SetEnvironmentVariable('pioasm_DIR', $pioCfgDir, 'User')
            $env:pioasm_DIR = $pioCfgDir
            Log-Ok "Set pioasm_DIR=$pioCfgDir"
            Add-ActionSummary 'pioasm' "prebuilt ($pioCfgDir)"
        } else {
            Log-Ok "pioasm ready at $pioBinDir"
            Add-ActionSummary 'pioasm' "prebuilt ($pioBinDir)"
        }
    } elseif ($DryRun) {
        Add-Summary 'pioasm' 'DRY-RUN' 'pico-sdk-tools pioasm'
    } else {
        Log-Warn 'Prebuilt pioasm not installed. Building .pio firmware will require a host C++ compiler (MSVC/MinGW) unless pico-sdk-tools is installed.'
        Add-Summary 'pioasm' 'WARN' 'download failed'
    }
} catch {
    Log-Warn "Could not install prebuilt pioasm automatically: $($_.Exception.Message)"
    Add-Summary 'pioasm' 'WARN' 'manual install needed'
}

# ----------------------------- 7. Readiness Gate ------------------------------
Log-Section '7. Pre-Install Readiness Gate'
if (-not $RequiredOk) {
    Write-Host "`nCOMPONENT            | STATUS     | DETAIL" -ForegroundColor White
    Write-Host '---------------------+------------+----------------------------------------'
    foreach ($item in $Summary) {
        Write-Host ('{0,-20} | {1,-10} | {2}' -f $item.Component, $item.Status, $item.Detail)
    }
    Log-Err "One or more REQUIRED runtime prerequisites failed. Aborting before frontend/backend npm install. Log: $LogFile"
    exit 1
}
Log-Ok 'All required runtime prerequisites verified! Proceeding to frontend & Express backend install.'

# ----------------------------- 8. App Install ---------------------------------
Log-Section '8. Frontend & Express Backend Installation'
Push-Location $ProjectRoot
try {
    if (-not $DryRun) {
        New-Item -ItemType Directory -Path (Join-Path $ProjectRoot 'data') -Force | Out-Null
        New-Item -ItemType Directory -Path (Join-Path $ProjectRoot 'projects') -Force | Out-Null
    }

    $EnvPath    = Join-Path $ProjectRoot '.env'
    $EnvExample = Join-Path $ProjectRoot '.env.example'
    if (-not (Test-Path $EnvPath) -and (Test-Path $EnvExample)) {
        if (-not $DryRun) {
            Copy-Item $EnvExample $EnvPath
            Log-Ok 'Created .env from .env.example'
        } else {
            Log-Skip '[DRY-RUN] Would create .env from .env.example'
        }
    } else {
        Log-Skip '.env already exists (preserving user configuration)'
    }

    # Safely write PICO_SDK_PATH into .env if not already explicitly set
    if (-not $DryRun -and (Test-Path $EnvPath) -and (Test-Path $SdkVersionFile)) {
        $envText = Get-Content -Path $EnvPath -Raw
        $escapedSdk = $SdkDir.Replace('\', '/')
        if ($envText -notmatch '(?m)^PICO_SDK_PATH=') {
            if ($envText -match '(?m)^#\s*PICO_SDK_PATH=') {
                $envText = $envText -replace '(?m)^#\s*PICO_SDK_PATH=.*$', "PICO_SDK_PATH=`"$escapedSdk`""
            } else {
                $envText += "`nPICO_SDK_PATH=`"$escapedSdk`"`n"
            }
            Set-Content -Path $EnvPath -Value $envText -Encoding UTF8
            Log-Ok "Set PICO_SDK_PATH=$escapedSdk in .env"
        } else {
            Log-Skip 'PICO_SDK_PATH already active in .env'
        }
    }

    $LockFile = Join-Path $ProjectRoot 'package-lock.json'
    $UsedIgnoreScripts = $false
    $NpmBaseArgs = @('--no-audit', '--no-fund')
    if (-not $HasMsvc) {
        $UsedIgnoreScripts = $true
        $NpmBaseArgs = @('--ignore-scripts', '--no-audit', '--no-fund')
        Log-Info 'VS C++ Build Tools not detected: using --ignore-scripts so better-sqlite3 uses its bundled prebuilt binary (skipping implicit node-gyp rebuild).'
    }

    if (Test-Path $LockFile) {
        $ciArgs = @('ci') + $NpmBaseArgs
        $ok = Invoke-Logged -Description 'npm ci' -FilePath 'npm.cmd' -Arguments $ciArgs
        if (-not $ok) {
            Log-Warn 'npm ci failed; retrying with npm install...'
            $installArgs = @('install') + $NpmBaseArgs
            if (-not (Invoke-Logged -Description 'npm install' -FilePath 'npm.cmd' -Arguments $installArgs)) {
                throw 'npm install failed.'
            }
        }
    } else {
        $installArgs = @('install') + $NpmBaseArgs
        if (-not (Invoke-Logged -Description 'npm install' -FilePath 'npm.cmd' -Arguments $installArgs)) {
            throw 'npm install failed.'
        }
    }
    Add-ActionSummary 'npm packages' 'node_modules ready'

    if (-not $DryRun) {
        if ($UsedIgnoreScripts) {
            $esbuildInstall = Join-Path $ProjectRoot 'node_modules\esbuild\install.js'
            if (Test-Path $esbuildInstall) {
                $null = Invoke-Logged -Description 'esbuild postinstall' -FilePath 'node' -Arguments @($esbuildInstall)
            }
        }

        Log-Info 'Verifying native better-sqlite3 addon...'
        $sqliteCheck = Invoke-Logged -Description 'verify better-sqlite3' -FilePath 'node' -Arguments @(
            '-e', "import('better-sqlite3').then(m => { const d = new m.default(':memory:'); d.prepare('SELECT 1').get(); d.close(); })"
        )
        if (-not $sqliteCheck) {
            Log-Warn 'Prebuilt better-sqlite3 failed to load; attempting rebuild...'
            if (-not $HasMsvc) {
                Log-Warn 'Visual Studio C++ Build Tools are not installed. If rebuild fails, install Microsoft.VisualStudio.2022.BuildTools (Desktop development with C++).'
            }
            if (-not (Invoke-Logged -Description 'npm rebuild better-sqlite3' -FilePath 'npm.cmd' -Arguments @('rebuild', 'better-sqlite3'))) {
                throw 'better-sqlite3 rebuild failed. Install Visual Studio C++ Build Tools and re-run.'
            }
        }
        Log-Ok 'better-sqlite3 native SQLite driver verified'
        Add-Summary 'SQLite native' 'OK' 'better-sqlite3 ready'
    }

    if ($SkipBuild) {
        Log-Skip 'TypeScript lint & Vite build skipped via -SkipBuild'
        Add-Summary 'Build & Lint' 'SKIP' '-SkipBuild'
    } else {
        if (-not (Invoke-Logged -Description 'npm run lint' -FilePath 'npm.cmd' -Arguments @('run', 'lint'))) {
            throw 'TypeScript lint failed.'
        }
        Log-Ok 'TypeScript check passed'

        if (-not (Invoke-Logged -Description 'npm run build' -FilePath 'npm.cmd' -Arguments @('run', 'build'))) {
            throw 'Vite production build failed.'
        }
        Log-Ok 'Frontend production bundle built cleanly'
        $bStatus = if ($DryRun) { 'DRY-RUN' } else { 'OK' }
        Add-Summary 'Build & Lint' $bStatus 'npm run lint && npm run build'
    }
} finally {
    Pop-Location
}

# ----------------------------- Final Summary ----------------------------------
Log-Section 'Installation Summary'
Write-Host ('{0,-20} | {1,-10} | {2}' -f 'COMPONENT', 'STATUS', 'DETAIL') -ForegroundColor White
Write-Host '---------------------+------------+----------------------------------------'
foreach ($item in $Summary) {
    $line = '{0,-20} | {1,-10} | {2}' -f $item.Component, $item.Status, $item.Detail
    Write-Host $line
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

Write-Host "`nLog file: $LogFile" -ForegroundColor White
Write-Host "`nNext steps:" -ForegroundColor White
Write-Host '  1. Open a NEW terminal (so updated PATH & PICO_SDK_PATH are active)'
Write-Host '  2. Start dev server (Express + Vite):  npm run dev'
Write-Host '  3. Open in browser:                    http://localhost:3000'
Write-Host '  4. Production start:                   npm run start'
