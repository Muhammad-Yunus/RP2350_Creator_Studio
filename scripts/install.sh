#!/usr/bin/env bash
# ==============================================================================
# RP2350 Creator Studio — Comprehensive Linux Installer
# Supports: Debian/Ubuntu (apt), Fedora/RHEL (dnf), Arch (pacman), openSUSE (zypper)
# Behavior: Pre-checks every dependency, skips already-installed tools, installs
#           missing ones safely, validates readiness gate BEFORE npm install,
#           logs everything to ./logs/install-YYYYMMDD-HHMMSS.log
# ==============================================================================

set -Eeuo pipefail

# ----------------------------- Defaults & Flags -------------------------------
SKIP_SDK=0
SKIP_PICOTOOL=0
SKIP_RISCV=0
SKIP_BUILD=0
DRY_RUN=0
SDK_DIR="${PICO_SDK_PATH:-$HOME/pico-sdk}"
MIN_NODE_MAJOR=20
MIN_CMAKE_MAJOR=3
MIN_CMAKE_MINOR=20
MIN_DISK_MB=3072
REQUIRED_OK=1

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
LOG_DIR="$PROJECT_ROOT/logs"
mkdir -p "$LOG_DIR"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
LOG_FILE="$LOG_DIR/install-$TIMESTAMP.log"

# Track results for summary table
declare -a SUMMARY_ITEMS=()
record_summary() {
  SUMMARY_ITEMS+=("$1|$2|$3")
}

# Colors (disabled when piped/non-tty)
if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'; C_BOLD=$'\033[1m'
  C_BLUE=$'\033[34m'; C_GREEN=$'\033[32m'
  C_YELLOW=$'\033[33m'; C_RED=$'\033[31m'
  C_CYAN=$'\033[36m'; C_MAGENTA=$'\033[35m'
else
  C_RESET=""; C_BOLD=""; C_BLUE=""; C_GREEN=""
  C_YELLOW=""; C_RED=""; C_CYAN=""; C_MAGENTA=""
fi

# ----------------------------- Logging Helpers --------------------------------
log_raw() {
  local level="$1" color="$2" msg="$3"
  local ts
  ts="$(date '+%Y-%m-%d %H:%M:%S')"
  printf '%s [%s] %s\n' "$ts" "$level" "$msg" >> "$LOG_FILE"
  printf '%s[%s]%s %s\n' "$color" "$level" "$C_RESET" "$msg"
}

log_info()    { log_raw "INFO   " "$C_BLUE"    "$*"; }
log_skip()    { log_raw "SKIP   " "$C_CYAN"    "$*"; }
log_install() { log_raw "INSTALL" "$C_MAGENTA" "$*"; }
log_ok()      { log_raw "OK     " "$C_GREEN"   "$*"; }
log_warn()    { log_raw "WARN   " "$C_YELLOW"  "$*"; }
log_error()   { log_raw "ERROR  " "$C_RED"     "$*"; }

log_section() {
  local title="$1"
  printf '\n%s=== %s ===%s\n' "$C_BOLD" "$title" "$C_RESET"
  printf '\n=== %s ===\n' "$title" >> "$LOG_FILE"
}

run_cmd() {
  local desc="$1"
  shift
  log_info "Exec: $*"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    log_skip "[DRY-RUN] Would run: $desc"
    return 0
  fi
  set +e
  "$@" >> "$LOG_FILE" 2>&1
  local rc=$?
  set -e
  if [[ $rc -ne 0 ]]; then
    log_error "$desc failed (exit code $rc). See log: $LOG_FILE"
    log_info "Last 20 lines from log:"
    tail -n 20 "$LOG_FILE" >&2 || true
    return $rc
  fi
  return 0
}

on_error() {
  local line="$1" cmd="$2" rc="$3"
  log_error "Unexpected failure at line $line (exit $rc): $cmd"
  log_error "Full installation trace saved to: $LOG_FILE"
}
trap 'on_error "$LINENO" "$BASH_COMMAND" "$?"' ERR

usage() {
  cat <<EOF
Usage: bash scripts/install.sh [options]

Options:
  --dry-run            Audit environment & dependencies without installing anything
  --skip-sdk           Skip cloning/verifying Raspberry Pi Pico SDK 2.x
  --skip-picotool      Skip building/installing picotool
  --skip-riscv         Skip optional RISC-V Hazard3 toolchain
  --skip-build         Skip final TypeScript lint & Vite production build
  --sdk-dir <path>     Custom path for Pico SDK checkout (default: \$HOME/pico-sdk)
  -h, --help           Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)       DRY_RUN=1; shift ;;
    --skip-sdk)      SKIP_SDK=1; shift ;;
    --skip-picotool) SKIP_PICOTOOL=1; shift ;;
    --skip-riscv)    SKIP_RISCV=1; shift ;;
    --skip-build)    SKIP_BUILD=1; shift ;;
    --sdk-dir)
      if [[ $# -lt 2 ]]; then log_error "--sdk-dir requires a path"; exit 1; fi
      SDK_DIR="$2"; shift 2 ;;
    -h|--help)       usage; exit 0 ;;
    *)               log_error "Unknown option: $1"; usage; exit 1 ;;
  esac
done

# ----------------------------- OS & Package Manager ---------------------------
PKG_MGR="none"
DISTRO_ID="unknown"
DISTRO_NAME="Linux"
SUDO=""
APT_UPDATED=0

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    log_warn "Not running as root and 'sudo' is unavailable. System package installs may fail."
  fi
fi

detect_platform() {
  if [[ -f /etc/os-release ]]; then
    # shellcheck source=/dev/null
    . /etc/os-release
    DISTRO_ID="${ID:-unknown}"
    DISTRO_NAME="${PRETTY_NAME:-Linux}"
  fi
  if command -v apt-get >/dev/null 2>&1; then PKG_MGR="apt"
  elif command -v dnf >/dev/null 2>&1; then PKG_MGR="dnf"
  elif command -v pacman >/dev/null 2>&1; then PKG_MGR="pacman"
  elif command -v zypper >/dev/null 2>&1; then PKG_MGR="zypper"
  else PKG_MGR="none"
  fi
}

pkg_refresh() {
  if [[ "$PKG_MGR" == "apt" && "$APT_UPDATED" -eq 0 ]]; then
    if [[ "$DRY_RUN" -eq 1 ]]; then
      log_skip "[DRY-RUN] Would run: $SUDO apt-get update"
    else
      log_info "Refreshing apt package index..."
      DEBIAN_FRONTEND=noninteractive $SUDO apt-get update -y >> "$LOG_FILE" 2>&1 || {
        log_error "apt-get update failed. Check internet/repositories."
        return 1
      }
    fi
    APT_UPDATED=1
  fi
}

pkg_install() {
  local label="$1"
  shift
  if [[ "$PKG_MGR" == "none" ]]; then
    log_warn "No supported package manager found. Please install manually: $*"
    return 1
  fi
  pkg_refresh || return 1
  log_install "Installing $label ($*) via $PKG_MGR..."
  case "$PKG_MGR" in
    apt)    DEBIAN_FRONTEND=noninteractive run_cmd "apt-get install $label" $SUDO apt-get install -y --no-install-recommends "$@" ;;
    dnf)    run_cmd "dnf install $label" $SUDO dnf install -y "$@" ;;
    pacman) run_cmd "pacman install $label" $SUDO pacman -S --noconfirm --needed "$@" ;;
    zypper) run_cmd "zypper install $label" $SUDO zypper --non-interactive install "$@" ;;
  esac
}

record_action() {
  local name="$1" detail="$2"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    record_summary "$name" "DRY-RUN" "$detail"
  else
    record_summary "$name" "INSTALLED" "$detail"
  fi
}

version_ge() {
  # Returns 0 if $1 >= $2 (dotted semantic versions)
  printf '%s\n%s\n' "$2" "$1" | sort -V -C
}

check_disk_space() {
  local avail_mb
  avail_mb="$(df -Pm "$PROJECT_ROOT" | awk 'NR==2 {print $4}')"
  if [[ -n "$avail_mb" && "$avail_mb" -lt "$MIN_DISK_MB" ]]; then
    log_warn "Low disk space: ${avail_mb}MB free (recommended >= ${MIN_DISK_MB}MB for Pico SDK + build artifacts)."
    record_summary "Disk Space" "WARN" "${avail_mb}MB free (< ${MIN_DISK_MB}MB recommended)"
  else
    log_ok "Disk space OK: ${avail_mb:-unknown}MB available"
    record_summary "Disk Space" "OK" "${avail_mb:-unknown}MB free"
  fi
}

check_network() {
  if command -v curl >/dev/null 2>&1; then
    if curl -fsSIL --max-time 6 https://registry.npmjs.org >/dev/null 2>&1; then
      log_ok "Network reachable (registry.npmjs.org)"
      return 0
    fi
  fi
  log_warn "Could not confirm HTTPS connectivity to registry.npmjs.org. Offline install may fail if caches are empty."
  return 0
}

# ----------------------------- Dependency Checks ------------------------------
ensure_core_host_tools() {
  log_section "1. Host Build Tools & Utilities"

  local missing_apt=() missing_dnf=() missing_pac=() missing_zyp=()
  local need_any=0

  local tools=("git" "curl" "gcc" "g++" "make" "python3" "pkg-config")
  for t in "${tools[@]}"; do
    if command -v "$t" >/dev/null 2>&1; then
      log_skip "$t already installed ($(command -v "$t"))"
      record_summary "$t" "SKIP" "$(command -v "$t")"
    else
      log_warn "$t is missing"
      need_any=1
      case "$t" in
        git)        missing_apt+=(git); missing_dnf+=(git); missing_pac+=(git); missing_zyp+=(git) ;;
        curl)       missing_apt+=(curl ca-certificates); missing_dnf+=(curl ca-certificates); missing_pac+=(curl); missing_zyp+=(curl) ;;
        gcc|g++|make) missing_apt+=(build-essential); missing_dnf+=(gcc gcc-c++ make); missing_pac+=(base-devel); missing_zyp+=(gcc gcc-c++ make) ;;
        python3)    missing_apt+=(python3); missing_dnf+=(python3); missing_pac+=(python); missing_zyp+=(python3) ;;
        pkg-config) missing_apt+=(pkg-config); missing_dnf+=(pkgconfig); missing_pac+=(pkgconf); missing_zyp+=(pkg-config) ;;
      esac
    fi
  done

  # libusb headers (needed for picotool)
  if pkg-config --exists libusb-1.0 2>/dev/null; then
    log_skip "libusb-1.0 dev headers already installed"
    record_summary "libusb-1.0-dev" "SKIP" "present"
  else
    log_warn "libusb-1.0 dev headers missing (required to build picotool)"
    need_any=1
    missing_apt+=(libusb-1.0-0-dev)
    missing_dnf+=(libusb1-devel)
    missing_pac+=(libusb)
    missing_zyp+=(libusb-1_0-devel)
  fi

  if [[ $need_any -eq 1 ]]; then
    # Deduplicate arrays cleanly
    local -a pkgs=()
    case "$PKG_MGR" in
      apt)    mapfile -t pkgs < <(printf '%s\n' "${missing_apt[@]}" | awk '!seen[$0]++') ;;
      dnf)    mapfile -t pkgs < <(printf '%s\n' "${missing_dnf[@]}" | awk '!seen[$0]++') ;;
      pacman) mapfile -t pkgs < <(printf '%s\n' "${missing_pac[@]}" | awk '!seen[$0]++') ;;
      zypper) mapfile -t pkgs < <(printf '%s\n' "${missing_zyp[@]}" | awk '!seen[$0]++') ;;
    esac
    if [[ ${#pkgs[@]} -gt 0 ]]; then
      if pkg_install "host build tools" "${pkgs[@]}"; then
        log_ok "Host build tools ready"
        record_action "Host Build Tools" "${pkgs[*]}"
      else
        log_error "Failed to install host build tools (needed for better-sqlite3 & picotool)."
        record_summary "Host Build Tools" "FAIL" "${pkgs[*]}"
        REQUIRED_OK=0
      fi
    fi
  else
    log_ok "All core host build tools already present"
  fi
}

ensure_node() {
  log_section "2. Node.js & npm Runtime"

  local need_install=0
  if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
    local node_ver major npm_ver
    node_ver="$(node -v | sed 's/^v//')"
    major="${node_ver%%.*}"
    npm_ver="$(npm -v)"
    if [[ "$major" -ge "$MIN_NODE_MAJOR" ]]; then
      log_skip "Node.js v$node_ver & npm v$npm_ver meet requirement (>= v$MIN_NODE_MAJOR)"
      record_summary "Node.js" "SKIP" "v$node_ver (npm $npm_ver)"
      return 0
    else
      log_warn "Node.js v$node_ver is older than required v$MIN_NODE_MAJOR; upgrading..."
      need_install=1
    fi
  else
    log_warn "Node.js / npm not found"
    need_install=1
  fi

  if [[ $need_install -eq 1 ]]; then
    if [[ "$DRY_RUN" -eq 1 ]]; then
      log_skip "[DRY-RUN] Would install Node.js 22 LTS"
      record_summary "Node.js" "DRY-RUN" "needs >= v$MIN_NODE_MAJOR"
      return 0
    fi

    if [[ "$PKG_MGR" == "apt" ]]; then
      log_install "Installing Node.js 22 LTS via NodeSource apt repository..."
      local setup_script
      setup_script="$(mktemp)"
      if curl -fsSL https://deb.nodesource.com/setup_22.x -o "$setup_script" >> "$LOG_FILE" 2>&1; then
        run_cmd "NodeSource 22.x setup" $SUDO bash "$setup_script" || true
        rm -f "$setup_script"
        pkg_install "nodejs" nodejs || true
      else
        rm -f "$setup_script"
        log_warn "NodeSource fetch failed, trying distro nodejs/npm..."
        pkg_install "nodejs npm" nodejs npm || true
      fi
    elif [[ "$PKG_MGR" == "dnf" ]]; then
      pkg_install "nodejs npm" nodejs npm || true
    elif [[ "$PKG_MGR" == "pacman" ]]; then
      pkg_install "nodejs npm" nodejs npm || true
    elif [[ "$PKG_MGR" == "zypper" ]]; then
      pkg_install "nodejs22 npm22" nodejs22 npm22 || pkg_install "nodejs npm" nodejs npm || true
    fi

    if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
      local nv mv
      nv="$(node -v | sed 's/^v//')"
      mv="${nv%%.*}"
      if [[ "$mv" -ge "$MIN_NODE_MAJOR" ]]; then
        log_ok "Node.js v$nv & npm v$(npm -v) ready"
        record_summary "Node.js" "INSTALLED" "v$nv"
      else
        log_error "Installed Node.js v$nv is still < v$MIN_NODE_MAJOR. Please install Node.js 22 LTS via nvm or nodejs.org."
        record_summary "Node.js" "FAIL" "v$nv (< v$MIN_NODE_MAJOR)"
        REQUIRED_OK=0
      fi
    else
      log_error "Node.js / npm installation failed."
      record_summary "Node.js" "FAIL" "not found after install"
      REQUIRED_OK=0
    fi
  fi
}

ensure_cmake_and_ninja() {
  log_section "3. CMake & Ninja Build Generator"

  # CMake >= 3.20
  local need_cmake=0
  if command -v cmake >/dev/null 2>&1; then
    local cmake_ver
    cmake_ver="$(cmake --version | head -n1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1 || echo "0.0.0")"
    if version_ge "$cmake_ver" "${MIN_CMAKE_MAJOR}.${MIN_CMAKE_MINOR}.0"; then
      log_skip "CMake $cmake_ver already installed (>= ${MIN_CMAKE_MAJOR}.${MIN_CMAKE_MINOR})"
      record_summary "CMake" "SKIP" "v$cmake_ver"
    else
      log_warn "CMake $cmake_ver is older than ${MIN_CMAKE_MAJOR}.${MIN_CMAKE_MINOR}"
      need_cmake=1
    fi
  else
    log_warn "CMake not found"
    need_cmake=1
  fi

  if [[ $need_cmake -eq 1 ]]; then
    if pkg_install "cmake" cmake; then
      log_ok "CMake ready: $(cmake --version 2>/dev/null | head -n1 || echo planned)"
      record_action "CMake" "$(cmake --version 2>/dev/null | head -n1 || echo cmake)"
    else
      log_warn "Could not install CMake automatically. Pico SDK builds will remain unavailable until installed."
      record_summary "CMake" "WARN" "install failed"
    fi
  fi

  # Ninja
  if command -v ninja >/dev/null 2>&1; then
    log_skip "Ninja $(ninja --version) already installed"
    record_summary "Ninja" "SKIP" "v$(ninja --version)"
  else
    local ninja_pkg="ninja-build"
    [[ "$PKG_MGR" == "pacman" ]] && ninja_pkg="ninja"
    if pkg_install "ninja" "$ninja_pkg"; then
      log_ok "Ninja ready"
      record_action "Ninja" "$(ninja --version 2>/dev/null || echo "$ninja_pkg")"
    else
      log_warn "Ninja install failed; GNU Make will be used as fallback generator."
      record_summary "Ninja" "WARN" "missing (make available)"
    fi
  fi
}

ensure_embedded_compilers() {
  log_section "4. RP2350 Cross-Compilers (ARM Cortex-M33 & RISC-V Hazard3)"

  # ARM Cortex-M33
  if command -v arm-none-eabi-gcc >/dev/null 2>&1; then
    log_skip "arm-none-eabi-gcc already installed ($(arm-none-eabi-gcc -dumpversion 2>/dev/null || echo ok))"
    record_summary "ARM GCC" "SKIP" "v$(arm-none-eabi-gcc -dumpversion 2>/dev/null || echo ok)"
  else
    local -a arm_pkgs=()
    case "$PKG_MGR" in
      apt)    arm_pkgs=(gcc-arm-none-eabi libnewlib-arm-none-eabi libstdc++-arm-none-eabi-newlib) ;;
      dnf)    arm_pkgs=(arm-none-eabi-gcc-cs arm-none-eabi-gcc-cs-c++ arm-none-eabi-newlib) ;;
      pacman) arm_pkgs=(arm-none-eabi-gcc arm-none-eabi-newlib) ;;
      zypper) arm_pkgs=(cross-arm-none-gcc cross-arm-none-newlib-devel) ;;
    esac
    if [[ ${#arm_pkgs[@]} -gt 0 ]] && pkg_install "ARM Cortex-M33 toolchain" "${arm_pkgs[@]}"; then
      log_ok "arm-none-eabi-gcc ready"
      record_action "ARM GCC" "${arm_pkgs[0]}"
    else
      log_warn "Could not install ARM Cortex-M33 toolchain. Firmware compilation requires arm-none-eabi-gcc."
      record_summary "ARM GCC" "WARN" "not installed"
    fi
  fi

  # RISC-V Hazard3 (optional)
  if [[ "$SKIP_RISCV" -eq 1 ]]; then
    log_skip "RISC-V Hazard3 toolchain skipped via --skip-riscv"
    record_summary "RISC-V GCC" "SKIP" "--skip-riscv"
  elif command -v riscv32-pico-elf-gcc >/dev/null 2>&1; then
    log_skip "riscv32-pico-elf-gcc already installed ($(riscv32-pico-elf-gcc -dumpversion 2>/dev/null || echo ok))"
    record_summary "RISC-V GCC" "SKIP" "v$(riscv32-pico-elf-gcc -dumpversion 2>/dev/null || echo ok)"
  elif command -v riscv32-unknown-elf-gcc >/dev/null 2>&1; then
    log_skip "riscv32-unknown-elf-gcc already installed ($(riscv32-unknown-elf-gcc -dumpversion 2>/dev/null || echo ok))"
    record_summary "RISC-V GCC" "SKIP" "v$(riscv32-unknown-elf-gcc -dumpversion 2>/dev/null || echo ok)"
  else
    local -a rv_pkgs=()
    case "$PKG_MGR" in
      apt)    rv_pkgs=(gcc-riscv64-unknown-elf) ;;
      pacman) rv_pkgs=(riscv32-elf-gcc riscv32-elf-newlib) ;;
      *)      rv_pkgs=() ;;
    esac
    if [[ "$PKG_MGR" == "pacman" ]] && pkg_install "RISC-V toolchain" "${rv_pkgs[@]}"; then
      log_ok "RISC-V toolchain installed"
      record_summary "RISC-V GCC" "INSTALLED" "installed"
    else
      log_warn "Optional 'riscv32-unknown-elf-gcc' not found (required only when targeting Hazard3 RISC-V mode). Install Raspberry Pi pico-sdk-tools / Core3V toolchain if needed."
      record_summary "RISC-V GCC" "WARN" "optional / not installed"
    fi
  fi
}

persist_env_export() {
  local key="$1" value="$2"
  local line="export ${key}=\"${value}\""
  for rc in "$HOME/.bashrc" "$HOME/.profile"; do
    if [[ -f "$rc" ]] && grep -Fq "${key}=" "$rc"; then
      log_skip "$key already referenced in $rc"
    elif [[ "$DRY_RUN" -eq 0 ]]; then
      printf '\n# Added by RP2350 Creator Studio installer\n%s\n' "$line" >> "$rc"
      log_ok "Persisted $key in $rc"
    fi
  done
}

upsert_dotenv_key() {
  local file="$1" key="$2" value="$3"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    log_skip "[DRY-RUN] Would set $key in $file"
    return 0
  fi
  if [[ -f "$file" ]] && grep -qE "^${key}=" "$file"; then
    log_skip "$key already configured in .env"
  elif [[ -f "$file" ]] && grep -qE "^#[[:space:]]*${key}=" "$file"; then
    local tmp_env
    tmp_env="$(mktemp)"
    awk -v k="$key" -v v="$value" '
      $0 ~ "^#[[:space:]]*" k "=" { print k "=\"" v "\""; next }
      { print }
    ' "$file" > "$tmp_env" && mv "$tmp_env" "$file"
    log_ok "Uncommented and set $key in .env"
  else
    printf '\n%s="%s"\n' "$key" "$value" >> "$file"
    log_ok "Added $key to .env"
  fi
}

ensure_pico_sdk() {
  log_section "5. Raspberry Pi Pico SDK 2.x"

  if [[ "$SKIP_SDK" -eq 1 ]]; then
    log_skip "Pico SDK skipped via --skip-sdk"
    record_summary "Pico SDK 2.x" "SKIP" "--skip-sdk"
    return 0
  fi

  if [[ -f "$SDK_DIR/pico_sdk_version.cmake" ]]; then
    local ver
    ver="$(grep -oE 'PICO_SDK_VERSION_STRING "[^"]+"' "$SDK_DIR/pico_sdk_version.cmake" | cut -d'"' -f2 || echo "unknown")"
    log_skip "Pico SDK $ver already exists at $SDK_DIR"
    export PICO_SDK_PATH="$SDK_DIR"
    # Ensure core submodules exist
    if [[ ! -d "$SDK_DIR/lib/tinyusb/src" ]]; then
      log_info "Initializing missing Pico SDK submodules..."
      run_cmd "pico-sdk submodule init" git -C "$SDK_DIR" submodule update --init --depth 1 lib/tinyusb || true
    fi
    persist_env_export "PICO_SDK_PATH" "$SDK_DIR"
    record_summary "Pico SDK 2.x" "SKIP" "v$ver ($SDK_DIR)"
    return 0
  fi

  if ! command -v git >/dev/null 2>&1; then
    log_warn "Git is missing; cannot clone Pico SDK."
    record_summary "Pico SDK 2.x" "WARN" "git missing"
    return 0
  fi

  log_install "Cloning Raspberry Pi Pico SDK 2.x into $SDK_DIR..."
  if run_cmd "git clone pico-sdk" git clone --depth 1 --branch master https://github.com/raspberrypi/pico-sdk.git "$SDK_DIR"; then
    run_cmd "git submodule update pico-sdk" git -C "$SDK_DIR" submodule update --init --depth 1 lib/tinyusb || \
      log_warn "TinyUSB submodule init failed; USB builds may require running: git -C \"$SDK_DIR\" submodule update --init"
    export PICO_SDK_PATH="$SDK_DIR"
    persist_env_export "PICO_SDK_PATH" "$SDK_DIR"
    log_ok "Pico SDK ready at $SDK_DIR"
    record_action "Pico SDK 2.x" "$SDK_DIR"
  else
    log_warn "Failed to clone Pico SDK from GitHub. You can re-run later without --skip-sdk."
    record_summary "Pico SDK 2.x" "WARN" "clone failed"
  fi
}

ensure_picotool() {
  log_section "6. picotool USB Flasher & Permissions"

  if [[ "$SKIP_PICOTOOL" -eq 1 ]]; then
    log_skip "picotool skipped via --skip-picotool"
    record_summary "picotool" "SKIP" "--skip-picotool"
  elif command -v picotool >/dev/null 2>&1; then
    log_skip "picotool already installed ($(picotool version 2>/dev/null | head -n1 || command -v picotool))"
    record_summary "picotool" "SKIP" "$(command -v picotool)"
  elif [[ -f "$SDK_DIR/pico_sdk_version.cmake" ]] && command -v cmake >/dev/null 2>&1 && pkg-config --exists libusb-1.0 2>/dev/null; then
    local tmp_dir
    tmp_dir="$(mktemp -d)"
    log_install "Building picotool from official Raspberry Pi source..."
    if run_cmd "git clone picotool" git clone --depth 1 https://github.com/raspberrypi/picotool.git "$tmp_dir/picotool"; then
      local gen_flag=()
      command -v ninja >/dev/null 2>&1 && gen_flag=(-G Ninja)
      if run_cmd "cmake configure picotool" cmake -S "$tmp_dir/picotool" -B "$tmp_dir/build" "${gen_flag[@]}" -DPICO_SDK_PATH="$SDK_DIR" -DCMAKE_BUILD_TYPE=Release && \
         run_cmd "cmake build picotool" cmake --build "$tmp_dir/build" --parallel; then
        if run_cmd "install picotool binary" $SUDO install -m 0755 "$tmp_dir/build/picotool" /usr/local/bin/picotool; then
          log_ok "picotool installed to /usr/local/bin/picotool"
          record_summary "picotool" "INSTALLED" "/usr/local/bin/picotool"
        else
          record_summary "picotool" "WARN" "install copy failed"
        fi
      else
        log_warn "picotool build failed. Check $LOG_FILE; you can still flash by dragging .uf2 to RPI-RP2/RP2350."
        record_summary "picotool" "WARN" "build failed"
      fi
    else
      record_summary "picotool" "WARN" "clone failed"
    fi
    rm -rf "$tmp_dir"
  else
    log_warn "Skipping picotool build because Pico SDK, CMake, or libusb-1.0-dev is not ready."
    record_summary "picotool" "WARN" "prereqs missing"
  fi

  # Check dialout/plugdev groups for Web Serial / USB access
  if id -nG "${USER:-$(id -un)}" 2>/dev/null | grep -qwE 'dialout|uucp|plugdev'; then
    log_ok "User '${USER:-$(id -un)}' has serial/USB group membership"
  else
    log_warn "User '${USER:-$(id -un)}' is not in 'dialout'/'plugdev'. For Web Serial access, run: sudo usermod -aG dialout,plugdev ${USER:-$(id -un)} (then re-login)."
  fi
}

install_app() {
  log_section "8. Frontend & Express Backend Installation"

  cd "$PROJECT_ROOT"

  # Ensure workspace directories exist
  if [[ "$DRY_RUN" -eq 0 ]]; then
    mkdir -p "$PROJECT_ROOT/data" "$PROJECT_ROOT/projects" "$LOG_DIR"
  fi

  # Initialize .env from .env.example safely (never overwrite existing secrets)
  if [[ ! -f "$PROJECT_ROOT/.env" && -f "$PROJECT_ROOT/.env.example" ]]; then
    if [[ "$DRY_RUN" -eq 0 ]]; then
      cp "$PROJECT_ROOT/.env.example" "$PROJECT_ROOT/.env"
      log_ok "Created .env from .env.example"
    else
      log_skip "[DRY-RUN] Would create .env from .env.example"
    fi
  else
    log_skip ".env already exists (preserving user configuration)"
  fi

  if [[ -f "$SDK_DIR/pico_sdk_version.cmake" ]]; then
    upsert_dotenv_key "$PROJECT_ROOT/.env" "PICO_SDK_PATH" "$SDK_DIR"
  fi

  # Install Node dependencies (clean ci when lockfile exists)
  if [[ -f "$PROJECT_ROOT/package-lock.json" ]]; then
    log_install "Installing npm packages with 'npm ci'..."
    if ! run_cmd "npm ci" npm ci --no-audit --no-fund; then
      log_warn "'npm ci' failed; attempting fallback 'npm install --no-audit --no-fund'..."
      run_cmd "npm install" npm install --no-audit --no-fund
    fi
  else
    log_install "Installing npm packages with 'npm install'..."
    run_cmd "npm install" npm install --no-audit --no-fund
  fi
  record_action "npm packages" "node_modules ready"

  # Verify native better-sqlite3 module loads cleanly
  if [[ "$DRY_RUN" -eq 0 ]]; then
    log_info "Verifying native better-sqlite3 addon..."
    if ! node -e "import('better-sqlite3').then(m => { const db = new m.default(':memory:'); db.prepare('SELECT 1').get(); db.close(); })" >> "$LOG_FILE" 2>&1; then
      log_warn "better-sqlite3 native binary mismatch; running 'npm rebuild better-sqlite3'..."
      run_cmd "rebuild better-sqlite3" npm rebuild better-sqlite3
      node -e "import('better-sqlite3').then(m => { const db = new m.default(':memory:'); db.prepare('SELECT 1').get(); db.close(); })" >> "$LOG_FILE" 2>&1 || {
        log_error "better-sqlite3 failed to load after rebuild. Ensure gcc/g++/python3 are installed."
        exit 1
      }
    fi
    log_ok "better-sqlite3 native SQLite driver verified"
    record_summary "SQLite native" "OK" "better-sqlite3 ready"
  fi

  if [[ "$SKIP_BUILD" -eq 1 ]]; then
    log_skip "TypeScript lint & Vite build skipped via --skip-build"
    record_summary "Build & Lint" "SKIP" "--skip-build"
  else
    log_info "Running TypeScript check (npm run lint)..."
    run_cmd "npm run lint" npm run lint
    log_ok "TypeScript check passed"

    log_info "Building frontend production bundle (npm run build)..."
    run_cmd "npm run build" npm run build
    log_ok "Frontend production bundle built cleanly"
    if [[ "$DRY_RUN" -eq 1 ]]; then
      record_summary "Build & Lint" "DRY-RUN" "npm run lint && npm run build"
    else
      record_summary "Build & Lint" "OK" "dist/ ready"
    fi
  fi
}

print_summary() {
  log_section "Installation Summary"
  printf '%-20s | %-10s | %s\n' "COMPONENT" "STATUS" "DETAIL"
  printf '%s\n' "---------------------+------------+----------------------------------------"
  for row in "${SUMMARY_ITEMS[@]}"; do
    IFS='|' read -r name status detail <<< "$row"
    printf '%-20s | %-10s | %s\n' "$name" "$status" "$detail"
    printf '%-20s | %-10s | %s\n' "$name" "$status" "$detail" >> "$LOG_FILE"
  done
  printf '\n%sLog file:%s %s\n' "$C_BOLD" "$C_RESET" "$LOG_FILE"
}

# ----------------------------- Main Flow --------------------------------------
log_section "RP2350 Creator Studio — Linux Installer"
detect_platform
log_info "OS: $DISTRO_NAME ($DISTRO_ID) | Arch: $(uname -m) | PkgMgr: $PKG_MGR"
log_info "Project: $PROJECT_ROOT | SDK target: $SDK_DIR"
log_info "Log file: $LOG_FILE"
[[ "$DRY_RUN" -eq 1 ]] && log_warn "Running in DRY-RUN mode — no changes will be made."

check_disk_space
check_network

ensure_core_host_tools
ensure_node
ensure_cmake_and_ninja
ensure_embedded_compilers
ensure_pico_sdk
ensure_picotool

log_section "7. Pre-Install Readiness Gate"
if [[ "$REQUIRED_OK" -ne 1 ]]; then
  print_summary
  log_error "One or more REQUIRED runtime prerequisites failed. Aborting before frontend/backend npm install."
  exit 1
fi
log_ok "All required runtime prerequisites verified! Proceeding to frontend & Express backend install."

install_app
print_summary

printf '\n%sNext steps:%s\n' "$C_BOLD" "$C_RESET"
printf '  1. Reload shell env (if PICO_SDK_PATH was added):  source ~/.bashrc\n'
printf '  2. Start dev server (Express + Vite):              npm run dev\n'
printf '  3. Open in browser:                                http://localhost:3000\n'
printf '  4. Production start:                               npm run start\n\n'
