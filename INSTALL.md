# RP2350 Creator Studio — Installation Guide

Installer otomatis lintas platform yang memeriksa seluruh dependensi sistem dan toolchain sebelum menginstal dependensi frontend (React/Vite) dan backend (Express/SQLite). Setiap tool yang sudah terinstal dan sesuai versi akan di-**skip**, sedangkan yang belum ada akan diinstal otomatis. Semua proses dicatat ke `./logs/install-YYYYMMDD-HHMMSS.log`.

## Linux (Ubuntu/Debian, Fedora, Arch, openSUSE)

```bash
chmod +x scripts/install.sh
bash scripts/install.sh
```

Opsi berguna:
- `bash scripts/install.sh --dry-run` — audit semua dependensi tanpa mengubah sistem
- `bash scripts/install.sh --skip-sdk` — lewati clone/update Pico SDK 2.x
- `bash scripts/install.sh --skip-picotool` — lewati build `picotool`
- `bash scripts/install.sh --skip-riscv` — lewati kompiler opsional RISC-V Hazard3
- `bash scripts/install.sh --skip-build` — lewati `npm run lint` & `npm run build`
- `bash scripts/install.sh --sdk-dir /opt/pico-sdk` — lokasi khusus checkout Pico SDK

Setelah selesai:
```bash
source ~/.bashrc
npm run dev
```

## Windows 10/11

Cara termudah: klik ganda `scripts\install.bat`, atau jalankan lewat PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

Opsi berguna:
- `-DryRun` — audit tanpa mengubah sistem
- `-SkipSdk` — lewati clone Pico SDK 2.x
- `-SkipPicotool` — lewati pengecekan `picotool`
- `-SkipRiscv` — lewati kompiler opsional RISC-V Hazard3
- `-SkipBuild` — lewati `npm run lint` & `npm run build`
- `-SdkDir D:\pico-sdk` — lokasi khusus checkout Pico SDK

Setelah selesai, buka terminal baru lalu jalankan:
```powershell
npm run dev
```

## Apa yang Dicek & Diinstal

1. **Prasyarat Wajib (Readiness Gate)**: Git, C/C++ build tools, Python 3, `pkg-config`, `libusb-1.0` headers (Linux), Node.js `>= 20` (rekomendasi 22 LTS), npm.
2. **Toolchain RP2350**: CMake `>= 3.20`, Ninja, `arm-none-eabi-gcc`, `riscv32-unknown-elf-gcc` (opsional), Raspberry Pi Pico SDK 2.x (`PICO_SDK_PATH`), `picotool` (opsional).
3. **Frontend & Backend Express**: membuat `.env` dari `.env.example` (tanpa menimpa file yang sudah ada), `npm ci`/`npm install`, verifikasi driver native `better-sqlite3`, `npm run lint`, dan `npm run build`.

## Troubleshooting

- **Gagal instal / error native `better-sqlite3`**: buka file log terbaru di `./logs/install-*.log` dan pastikan C++ build tools (`build-essential` di Linux atau Visual Studio C++ Build Tools di Windows) tersedia.
- **Web Serial / USB akses ditolak (Linux)**: jalankan `sudo usermod -aG dialout,plugdev $USER`, lalu logout & login ulang.
- **`PICO_SDK_PATH` belum terbaca di backend**: pastikan baris `PICO_SDK_PATH="..."` aktif di `.env` (server otomatis memuat `.env` saat startup).
