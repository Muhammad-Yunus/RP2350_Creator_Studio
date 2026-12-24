<div align="center">

<img src="https://cdn.simpleicons.org/raspberrypi/C51A4A" alt="Raspberry Pi Logo" width="56" />

# RP2350 Creator Studio

**PSoC Creator-style visual schematic IDE, Visual PIO Studio, interactive Pico 2 pinout configurator, and Pico SDK 2.x firmware studio for the Raspberry Pi Pico 2 (RP2350A).**

[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=0F172A)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite 8](https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-4.21-0F172A?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![SQLite + Drizzle](https://img.shields.io/badge/SQLite-Drizzle_ORM-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://orm.drizzle.team/)
[![RP2350A](https://img.shields.io/badge/Target-RP2350A_Pico_2-C51A4A?style=flat-square&logo=raspberrypi&logoColor=white)](https://www.raspberrypi.com/documentation/microcontrollers/silicon.html)
[![Pico SDK 2.x](https://img.shields.io/badge/Pico_SDK-2.x_(ARM%20%7C%20RISC--V)-10B981?style=flat-square)](https://github.com/raspberrypi/pico-sdk)
[![Web Serial](https://img.shields.io/badge/Telemetry-Web_Serial_API-2563EB?style=flat-square)](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API)

[Screenshots](#-screenshots) · [Features](#-key-features) · [Project Structure](#-project-structure) · [Architecture](#-system-architecture) · [Tech Stack](#-tech-stack) · [How to Build](#-how-to-build) · [How to Deploy](#-how-to-deploy)

</div>

---

## 📸 Screenshots

### Schematic Workspace & Interactive Pico 2 Pinout Configurator
![RP2350 Creator Studio — Schematic Overview](docs/schematic-overview.png)

<table align="center">
  <tr>
    <td align="center" width="50%">
      <img src="docs/split-code-view.png" alt="Split View — Schematic and Generated Code" width="100%" /><br />
      <sub><b>Split View</b> — Live schematic alongside generated Pico SDK 2.x C firmware</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/code-viewer.png" alt="Code Viewer — Generated Pico SDK 2.x Files" width="100%" /><br />
      <sub><b>Code Viewer</b> — CodeMirror 6 viewer for <code>main.c</code>, headers, <code>CMakeLists.txt</code> &amp; <code>.pio</code></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/visual-pio-studio.png" alt="Visual PIO Studio" width="100%" /><br />
      <sub><b>Visual PIO Studio</b> — Instruction builder, hex encoder, live <code>pioasm</code> check &amp; cycle timing diagram</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/presets-gallery.png" alt="Presets & Workspace Projects" width="100%" /><br />
      <sub><b>Presets &amp; Workspace Registry</b> — Built-in RP2350 reference designs backed by SQLite &amp; disk projects</sub>
    </td>
  </tr>
</table>

---

## ✨ Key Features

- **PSoC Creator-Style Schematic Canvas** — Drag-and-drop 36 RP2350 peripheral, PIO, HSTX DVI, USB, analog, and logic gate blocks with obstacle-avoiding orthogonal wire routing and Fit-to-Canvas navigation.
- **Real Raspberry Pi Pico 2 Pinout Configurator** — Flush-aligned top-down Pico 2 PCB view with live color-coded GPIO allocation, SWD callout, pin locking, and resource usage summary (`PIO`, `SM`, `DMA`, `PWM`, `HSTX`, `USB`, `ADC`).
- **Visual PIO Studio** — Build RP2350 `.pio` programs visually (drag-and-drop instructions, `side_set`, delay slots, FIFO join, `clkdiv`) or edit raw assembly with real-time validation, 16-bit opcode encoding, and cycle timing derivation.
- **Live Firmware Codegen & Export** — Generates `CMakeLists.txt`, `src/main.c`, `src/schematic_init.h`, `src/generated/peripherals.c`, and `pio/*.pio` files directly to disk (`./projects/<slug>/`) or as a downloadable `.zip` archive.
- **Native Pico SDK 2.x Build & Flashing** — Streams real `cmake` / `ninja` / `pioasm` build logs over SSE for dual-core **ARM Cortex-M33 (`rp2350-arm-s`)** or **Hazard3 RISC-V (`rp2350-riscv`)**, supports `.uf2` download, and integrates `picotool` flashing.
- **Web Serial Monitor & Live Probe** — Connect directly to a Raspberry Pi Pico 2 over USB CDC in Chromium-based browsers for serial TX/RX and 4-channel telemetry traces.
- **3 Ready-to-Use Reference Presets** — `pico2_dvi_pio_demo`, `analog_sensor_frontend`, and `usb_hid_audio_capsense`.

---

## 📁 Project Structure

```text
rp2350-creator-studio/
├── docs/                          # README screenshots & documentation assets
│   ├── code-viewer.png
│   ├── presets-gallery.png
│   ├── schematic-overview.png
│   ├── split-code-view.png
│   └── visual-pio-studio.png
├── projects/                      # Persisted RP2350 firmware workspaces (auto-generated on disk)
│   ├── analog_sensor_frontend/
│   ├── pico2_dvi_pio_demo/
│   └── usb_hid_audio_capsense/
├── public/
│   └── assets/
│       ├── pico2-board.jpg        # Tracked official Pico 2 top-down PCB photo
│       └── aistudio/              # Ignored in .gitignore (local AI Studio attachments)
├── scripts/                       # Cross-platform dependency & toolchain installers
│   ├── install.sh                 # Linux (Ubuntu/Debian, Fedora, Arch, openSUSE)
│   ├── install.ps1                # Windows 10/11 PowerShell installer
│   └── install.bat                # Windows launcher wrapper
├── server/
│   ├── db/
│   │   ├── index.ts               # SQLite (WAL + FK) init & pin_rules seed
│   │   └── schema.ts              # Drizzle ORM schema (projects, presets, pin_rules, build_history)
│   └── zip.ts                     # Zero-dependency binary ZIP writer for project export
├── shared/                        # Isomorphic logic shared by frontend & Express backend
│   ├── catalog.ts                 # 36 RP2350 schematic block definitions
│   ├── codegen.ts                 # Pico SDK 2.x C, header, CMake & .pio generator
│   ├── drc.ts                     # Design Rule Check & resource estimator
│   ├── pioAssembler.ts            # .pio parser, validator & 16-bit opcode encoder
│   ├── presets.ts                 # Built-in reference schematic presets
│   └── types.ts                   # Shared TypeScript interfaces
├── src/
│   ├── components/
│   │   ├── nodes/
│   │   │   ├── OrthogonalEdge.tsx # Custom orthogonal wire edge renderer
│   │   │   └── PsocNode.tsx       # Schematic block, gate, analog, pin & ISR node renderer
│   │   ├── BlockLibraryPanel.tsx  # Searchable & draggable component catalog
│   │   ├── BottomTerminalPanel.tsx# System Log, Serial Monitor & DRC Problems dock
│   │   ├── CodeViewerPanel.tsx    # CodeMirror 6 generated firmware viewer
│   │   ├── ErrorBoundary.tsx      # Root React error boundary
│   │   ├── PicoPinoutPanel.tsx    # Interactive Pico 2 PCB & 40-pin callout configurator
│   │   ├── PresetsGalleryView.tsx # Presets & SQLite project manager view
│   │   ├── RightInspectorPanel.tsx# Web Serial Live Probe & Block Properties inspector
│   │   ├── SchematicCanvas.tsx    # React Flow canvas, grid, minimap & Fit-to-Canvas controls
│   │   ├── StudioModals.tsx       # New Project, Settings/Toolchain & Help modals
│   │   ├── TopHeaderBar.tsx       # Raspberry Pi header, menus, mode tabs & build actions
│   │   └── VisualPioStudio.tsx    # Visual PIO builder & raw .pio editor
│   ├── store/
│   │   └── useStudioStore.ts      # Zustand global IDE state, undo/redo, API & SSE actions
│   ├── utils/
│   │   └── orthogonalRouter.ts  # Obstacle-avoiding orthogonal A* wire router
│   ├── App.tsx
│   ├── index.css                  # Tailwind CSS v4 & forced-light schematic variables
│   └── main.tsx
├── server.ts                      # Express API + SSE build runner + Vite dev/static middleware
├── INSTALL.md                     # Detailed toolchain & installer guide
├── .env.example                   # Environment variable template
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 🏗️ System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend SPA (React 19 + Vite 8 + Tailwind v4)"]
        UI["IDE Shell & Panels\n(Pinout · Library · Canvas · Inspector · Dock)"]
        PIO["Visual PIO Studio\n& CodeMirror 6 Viewer"]
        Store["Zustand Store\n(Graph · Undo/Redo · Serial State)"]
        Router["Orthogonal A* Wire Router"]
        WebSerial["Browser Web Serial API\n(USB CDC Telemetry / TX-RX)"]
    end

    subgraph Shared["Shared Core (shared/)"]
        Catalog["Block Catalog\n& Reference Presets"]
        DRC["DRC Engine &\nResource Estimator"]
        ASM["PIO Assembler\n& Validator"]
        Codegen["Pico SDK 2.x\nCode Generator"]
    end

    subgraph Server["Backend Server (Express + tsx/Node)"]
        API["REST API & SSE\n(/api/projects, /build, /flash, /export.zip)"]
        DB["SQLite (WAL Mode)\nvia Drizzle ORM"]
        FS["Project Workspace FS\n(./projects/&lt;slug&gt;/)"]
        Zip["Binary ZIP Builder\n(server/zip.ts)"]
    end

    subgraph Native["Local RP2350 Toolchain (Host OS)"]
        CMake["CMake + Ninja/Make"]
        GCC["arm-none-eabi-gcc /\nriscv32-unknown-elf-gcc"]
        SDK["Pico SDK 2.x\n(PICO_SDK_PATH)"]
        Picotool["picotool\n(UF2 Flash)"]
    end

    Hardware["Raspberry Pi Pico 2\n(RP2350A)"]

    UI <--> Store
    PIO <--> Store
    UI --> Router
    Store --> Shared
    Store <-->|"REST + SSE Stream"| API
    WebSerial <-->|"USB CDC"| Hardware

    API --> Shared
    API <--> DB
    API <--> FS
    API --> Zip
    API -->|"spawn"| CMake
    CMake --> GCC
    CMake --> SDK
    GCC -->|"firmware.uf2"| FS
    API -->|"flash"| Picotool
    Picotool <-->|"BOOTSEL USB"| Hardware
```

### API Overview

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/system/toolchain` | Detect `cmake`, `ninja`/`make`, ARM/RISC-V GCC, `picotool`, and `PICO_SDK_PATH` |
| `GET` | `/api/system/devices` | List connected USB/serial RP2350 devices |
| `GET` | `/api/pin-rules` | Fetch RP2350 pin mux & exclusive group constraints from SQLite |
| `GET` | `/api/presets` | List built-in reference schematic presets |
| `GET` / `POST` | `/api/projects` | List or create workspace projects |
| `GET` / `DELETE` | `/api/projects/:slug` | Load or delete a project (SQLite + disk) |
| `PUT` | `/api/projects/:slug/save` | Persist graph & regenerate firmware files on disk |
| `GET` | `/api/projects/:slug/files` | List generated files with sizes & SHA-256 prefixes |
| `GET` | `/api/projects/:slug/builds` | Fetch build history for a project |
| `POST` | `/api/projects/:slug/build` | Run `.pio` validation & stream native Pico SDK build logs via SSE |
| `GET` | `/api/projects/:slug/firmware.uf2` | Download compiled `.uf2` firmware binary |
| `POST` | `/api/projects/:slug/flash` | Flash compiled `.uf2` to Pico 2 via `picotool` |
| `GET` | `/api/projects/:slug/export.zip` | Export full Pico SDK 2.x project as a downloadable `.zip` |

---

## 🧰 Tech Stack

| Layer | Technology |
| :--- | :--- |
| **UI & Rendering** | React 19, Tailwind CSS v4, Lucide React, `@xyflow/react` v13, custom orthogonal A* edge router |
| **Code & PIO Editing** | CodeMirror 6 (`@codemirror/lang-cpp`), custom RP2350 `.pio` parser/validator/encoder |
| **State Management** | Zustand 5 with Undo/Redo snapshot history |
| **Hardware Comm** | Browser Web Serial API (USB CDC live monitor & 4-channel telemetry) |
| **Backend & Validation** | Express 4, Server-Sent Events (SSE), Zod 4, `node:zlib` ZIP writer |
| **Persistence** | SQLite (`better-sqlite3`, WAL mode, foreign keys on) + Drizzle ORM + local `./projects/` files |
| **Build Tooling** | TypeScript 7, Vite 8.3, `tsx`, esbuild |
| **Embedded Target** | Raspberry Pi Pico 2 (RP2350A), Pico SDK 2.x, CMake, Ninja, `arm-none-eabi-gcc`, `riscv32-unknown-elf-gcc`, `picotool` |

---

## 🛠️ How to Build

### 1. Automatic Setup (Recommended)

Use the included cross-platform installers to check and install Node.js, C/C++ build tools, CMake, Ninja, ARM/RISC-V compilers, Pico SDK 2.x, `picotool`, and npm packages (see [`INSTALL.md`](INSTALL.md) for all flags):

**Linux (Ubuntu/Debian, Fedora, Arch, openSUSE):**
```bash
chmod +x scripts/install.sh
bash scripts/install.sh
```

**Windows 10/11 (PowerShell or double-click `scripts\install.bat`):**
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install.ps1
```

### 2. Manual Development Build

**Prerequisites:** Node.js **22 LTS** (recommended; `zlib.crc32` ZIP export requires Node `>= 22.2`), npm/bun, and C++ build tools for native `better-sqlite3`.

```bash
# 1. Configure environment variables
cp .env.example .env

# 2. Install dependencies
npm install

# 3. Start full-stack dev server (Express + Vite middleware on port 3000)
npm run dev
```

Open `http://localhost:3000`.

### 3. Typecheck & Production Frontend Build

```bash
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Bundle SPA into ./dist/
```

### 4. Compiling Generated RP2350 Firmware (`.uf2`)

Either click **Build (Pico SDK)** in the IDE header (when local toolchain is installed), or export the project ZIP and build manually:

```bash
export PICO_SDK_PATH=/path/to/pico-sdk
cd <project_slug>

# ARM Cortex-M33 (default)
cmake -B build -DPICO_PLATFORM=rp2350-arm-s
cmake --build build

# Or Hazard3 RISC-V
cmake -B build -DPICO_PLATFORM=rp2350-riscv
cmake --build build

# Flash to Pico 2 in BOOTSEL mode
picotool load -f build/<project_slug>.uf2
```

---

## 🚀 How to Deploy

### Environment Variables (`.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | Port for the Express HTTP server |
| `PICO_SDK_PATH` | *(unset)* | Absolute path to your local Pico SDK 2.x checkout for native `.uf2` compilation |
| `APP_URL` | *(optional)* | Public base URL when deployed behind a reverse proxy or cloud host |

### Production Server (Self-Hosted / VPS / Container)

```bash
# Build frontend assets into ./dist/
npm run build

# Start Express server serving API + static ./dist/
NODE_ENV=production PORT=3000 npm start
```

> **Note:** `npm start` executes `node server.ts` directly (requires Node.js with native TypeScript strip-types support, or run via `npx tsx server.ts` on Node 20/22 without `--experimental-strip-types`). Make sure the runtime user has write permissions to `./data/` (SQLite database) and `./projects/` (generated firmware workspaces).

### Deployment Considerations
- **Persistent Volumes**: Mount `./data` and `./projects` to persistent storage so SQLite project records and generated files survive restarts.
- **Native Firmware Builds**: If you want in-app `.uf2` compilation in production, install `cmake`, `ninja-build`, `gcc-arm-none-eabi`, optional `riscv32-unknown-elf-gcc`, `picotool`, and set `PICO_SDK_PATH` inside the server container/host.
- **Web Serial API**: Browser USB access requires **HTTPS** (or `http://localhost`) in Chromium-based browsers (Chrome, Edge).
- **Linux USB Permissions**: Grant serial/USB access with `sudo usermod -aG dialout,plugdev $USER`, then log out and back in.

---

## 🧹 Keeping AI Studio Attachments Out of Git

`public/assets/aistudio/` is listed in `.gitignore`. The production Pico 2 board photo used by the app is stored separately at `public/assets/pico2-board.jpg`.

If `public/assets/aistudio/` was previously pushed to your Git remote, untrack it without deleting local files:

```bash
git rm -r --cached public/assets/aistudio
git commit -m "chore: stop tracking public/assets/aistudio"
git push
```

---

## 📄 License

Distributed for educational and hardware prototyping use with the Raspberry Pi Pico 2 (RP2350A).
