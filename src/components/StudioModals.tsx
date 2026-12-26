import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Usb, X, XCircle } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore.ts';
import type { ArchitectureTarget } from '../../shared/types.ts';

function ToolRow({ label, installed, detail }: { label: string; installed: boolean; detail: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 border-b border-slate-100 last:border-b-0 text-[12px]">
      <div className="flex items-center gap-2 shrink-0">
        {installed ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        ) : (
          <XCircle className="w-4 h-4 text-slate-400 shrink-0" />
        )}
        <span className="font-mono font-medium text-slate-800 whitespace-nowrap">{label}</span>
      </div>
      <span className="font-mono text-[11px] text-slate-500 truncate min-w-0 text-right" title={detail}>{detail}</span>
    </div>
  );
}

export function SettingsModal() {
  const {
    settingsOpen,
    toolchain,
    buildHistory,
    diskFiles,
    projectSlug,
    sysClockMhz,
    enableUsbStdio,
    enableUartStdio,
    setSettingsOpen,
    setSysClockMhz,
    setStdioFlags,
    fetchToolchain,
    addSystemLog,
  } = useStudioStore();

  const [deviceProbe, setDeviceProbe] = useState<string | null>(null);

  if (!settingsOpen) return null;

  const probeDevices = async () => {
    setDeviceProbe('Probing...');
    try {
      const res = await fetch('/api/system/devices');
      const data = (await res.json()) as { picotoolInstalled: boolean; devices: string[]; note?: string };
      if (!data.picotoolInstalled) {
        setDeviceProbe(data.note || 'picotool not installed.');
      } else if (data.devices.length > 0) {
        setDeviceProbe(`Detected: ${data.devices.join(', ')}`);
      } else {
        setDeviceProbe(data.note || 'No RP2350 device in BOOTSEL mode.');
      }
      addSystemLog('info', `BOOTSEL probe complete.`, 'picotool');
    } catch (err) {
      setDeviceProbe(err instanceof Error ? err.message : 'Probe failed.');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-[4px] shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-display text-[14px] font-semibold text-slate-900">
            Toolchain, Disk Manifest &amp; Project Settings
          </h3>
          <button type="button" onClick={() => setSettingsOpen(false)} className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Clock & Stdio */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-3 border-b border-slate-200">
            <div>
              <div className="text-[12px] font-semibold text-slate-900">System Clock (PLL_SYS)</div>
              <div className="text-[11px] text-slate-500 mb-1.5">RP2350A clock frequency for codegen</div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={12}
                  max={200}
                  value={sysClockMhz}
                  onChange={(e) => setSysClockMhz(Number(e.target.value) || 150)}
                  className="w-20 px-2 py-1 font-mono text-[12px] border border-slate-300 rounded-[2px]"
                />
                <span className="font-mono text-[11.5px] text-slate-600">MHz</span>
              </div>
            </div>

            <div>
              <div className="text-[12px] font-semibold text-slate-900">Pico SDK Stdio Output</div>
              <div className="text-[11px] text-slate-500 mb-1.5">Generated in CMakeLists.txt</div>
              <div className="flex items-center gap-4 text-[12px]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableUsbStdio}
                    onChange={(e) => setStdioFlags(e.target.checked, enableUartStdio)}
                    className="accent-[#C51A4A]"
                  />
                  <span>USB CDC</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableUartStdio}
                    onChange={(e) => setStdioFlags(enableUsbStdio, e.target.checked)}
                    className="accent-[#C51A4A]"
                  />
                  <span>UART0</span>
                </label>
              </div>
            </div>
          </div>

          {/* Host Toolchain */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[12px] font-semibold text-slate-900">Host Pico SDK 2.x Toolchain</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void probeDevices()}
                  className="flex items-center gap-1 px-2 py-0.5 text-[11px] border border-slate-200 rounded-[2px] hover:bg-slate-50 cursor-pointer"
                >
                  <Usb className="w-3 h-3" />
                  <span>Probe BOOTSEL</span>
                </button>
                <button
                  type="button"
                  onClick={() => void fetchToolchain()}
                  className="flex items-center gap-1 px-2 py-0.5 text-[11px] border border-slate-200 rounded-[2px] hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Re-scan</span>
                </button>
              </div>
            </div>
            <div className="border border-slate-200 rounded-[3px] px-3 py-1 bg-slate-50/50">
              {!toolchain ? (
                <div className="py-3 text-[12px] text-slate-500">Probing host environment...</div>
              ) : (
                <>
                  <ToolRow label="cmake" installed={toolchain.cmake.installed} detail={toolchain.cmake.version || 'Not installed'} />
                  <ToolRow label="ninja" installed={toolchain.ninja.installed} detail={toolchain.ninja.version || 'Not installed'} />
                  <ToolRow label="make" installed={toolchain.make.installed} detail={toolchain.make.version || 'Not installed'} />
                  <ToolRow label="arm-none-eabi-gcc" installed={toolchain.armGcc.installed} detail={toolchain.armGcc.version || 'Not installed'} />
                  <ToolRow
                    label={
                      toolchain.riscvGcc.path
                        ? toolchain.riscvGcc.path.split(/[\\/]/).pop()?.replace(/\.exe$/i, '') || 'riscv32-pico-elf-gcc'
                        : 'riscv32-pico-elf-gcc'
                    }
                    installed={toolchain.riscvGcc.installed}
                    detail={toolchain.riscvGcc.version || 'Not installed'}
                  />
                  <ToolRow label="picotool" installed={toolchain.picotool.installed} detail={toolchain.picotool.version || 'Not installed'} />
                  <ToolRow
                    label="PICO_SDK_PATH"
                    installed={toolchain.picoSdkExists}
                    detail={toolchain.picoSdkPath ? `${toolchain.picoSdkPath}${toolchain.sdkVersion ? ` (v${toolchain.sdkVersion})` : ''}` : 'Not configured'}
                  />
                </>
              )}
            </div>
            {deviceProbe && (
              <div className="mt-1.5 text-[11px] font-mono text-slate-600">{deviceProbe}</div>
            )}
          </div>

          {/* Real Disk Files Manifest */}
          {diskFiles.length > 0 && (
            <div>
              <div className="text-[12px] font-semibold text-slate-900 mb-2">
                Verified Files on Disk (./projects/{projectSlug}/)
              </div>
              <div className="border border-slate-200 rounded-[3px] overflow-hidden">
                <table className="w-full text-[11px] font-mono text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-1.5">Path</th>
                      <th className="px-2.5 py-1.5 text-right">Size</th>
                      <th className="px-2.5 py-1.5 text-right">SHA-256</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {diskFiles.map((f) => (
                      <tr key={f.path}>
                        <td className="px-2.5 py-1.5 text-slate-800">{f.path}</td>
                        <td className="px-2.5 py-1.5 text-right text-slate-600 tabular-nums">{f.sizeBytes} B</td>
                        <td className="px-2.5 py-1.5 text-right text-slate-500">{f.sha256}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Build History */}
          {buildHistory.length > 0 && (
            <div>
              <div className="text-[12px] font-semibold text-slate-900 mb-2">Build History (SQLite)</div>
              <div className="border border-slate-200 rounded-[3px] overflow-hidden">
                <table className="w-full text-[11px] font-mono text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-2.5 py-1.5">Platform</th>
                      <th className="px-2.5 py-1.5">Status</th>
                      <th className="px-2.5 py-1.5 text-right">UF2</th>
                      <th className="px-2.5 py-1.5 text-right">Duration</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {buildHistory.slice(0, 6).map((b) => (
                      <tr key={b.id}>
                        <td className="px-2.5 py-1.5">{b.platform}</td>
                        <td className="px-2.5 py-1.5">{b.status}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{b.uf2Bytes > 0 ? `${b.uf2Bytes} B` : '—'}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{b.durationMs} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="px-3 py-1.5 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[3px] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export function NewProjectModal() {
  const { newProjectOpen, presetsList, setNewProjectOpen, createNewProject, setWorkspaceMode } = useStudioStore();
  const [name, setName] = useState('my_pico2_project');
  const [presetId, setPresetId] = useState('pico2_dvi_pio_demo');
  const [arch, setArch] = useState<ArchitectureTarget>('rp2350-arm-s');
  const [error, setError] = useState('');

  if (!newProjectOpen) return null;

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 48);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug) {
      setError('Enter a valid project name.');
      return;
    }
    setError('');
    const result = await createNewProject({ slug, name: name.trim(), presetId: presetId || undefined, architecture: arch });
    if (result.ok) {
      setNewProjectOpen(false);
      setWorkspaceMode('schematic');
    } else {
      setError(result.error || 'Could not create project.');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white border border-slate-200 rounded-[4px] shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-display text-[14px] font-semibold text-slate-900">Create New RP2350 Project</h3>
          <button type="button" onClick={() => setNewProjectOpen(false)} className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-[12px]">
          <label className="block">
            <span className="block text-[11px] font-medium text-slate-700 mb-1">Project Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-[2px] focus:outline-none focus:border-[#C51A4A]"
            />
            <span className="block text-[10.5px] font-mono text-slate-500 mt-1">
              Folder: ./projects/{slug || '...'}/
            </span>
          </label>

          <label className="block">
            <span className="block text-[11px] font-medium text-slate-700 mb-1">Starting Template</span>
            <select
              value={presetId}
              onChange={(e) => setPresetId(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-[2px] bg-white"
            >
              <option value="">Blank Schematic</option>
              {presetsList.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.category})</option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-[11px] font-medium text-slate-700 mb-1">Core Architecture</span>
            <select
              value={arch}
              onChange={(e) => setArch(e.target.value as ArchitectureTarget)}
              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-[2px] bg-white"
            >
              <option value="rp2350-arm-s">rp2350-arm-s (Dual ARM Cortex-M33)</option>
              <option value="rp2350-riscv">rp2350-riscv (Dual RISC-V Hazard3)</option>
            </select>
          </label>

          {error && <div className="text-[11.5px] text-red-700">{error}</div>}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setNewProjectOpen(false)}
            className="px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-[12px] rounded-[3px] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-3 py-1.5 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[3px] cursor-pointer"
          >
            Create Project
          </button>
        </div>
      </form>
    </div>
  );
}

export function SavePresetCopyModal() {
  const {
    saveCopyOpen,
    projectSlug,
    projectName,
    projectsList,
    setSaveCopyOpen,
    savePresetAsNewProject,
  } = useStudioStore();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!saveCopyOpen) return;
    const base = (projectSlug || 'project').replace(/_copy(_\d+)?$/, '');
    const existingSlugs = new Set(projectsList.map((p) => p.slug));
    let candidate = `${base}_copy`;
    let n = 2;
    while (existingSlugs.has(candidate)) {
      candidate = `${base}_copy_${n}`;
      n += 1;
    }
    setName(candidate);
    setError('');
  }, [saveCopyOpen, projectSlug, projectsList]);

  if (!saveCopyOpen) return null;

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 48);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug) {
      setError('Enter a valid project name.');
      return;
    }
    setError('');
    setSubmitting(true);
    const result = await savePresetAsNewProject(slug, name.trim() || slug);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error || 'Could not save project copy.');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white border border-slate-200 rounded-[4px] shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-display text-[14px] font-semibold text-slate-900">Save Preset as New Project Copy</h3>
          <button type="button" onClick={() => setSaveCopyOpen(false)} className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-[12px]">
          <p className="text-[11.5px] text-slate-600 leading-relaxed">
            Preset <span className="font-mono font-semibold text-slate-800">{projectName}</span> is static and will not be modified. Save your edits as a new project copy:
          </p>
          <label className="block">
            <span className="block text-[11px] font-medium text-slate-700 mb-1">New Project Name</span>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-[2px] focus:outline-none focus:border-[#C51A4A]"
            />
            <span className="block text-[10.5px] font-mono text-slate-500 mt-1">
              Folder: ./projects/{slug || '...'}/
            </span>
          </label>
          {error && <div className="text-[11.5px] text-red-700">{error}</div>}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setSaveCopyOpen(false)}
            className="px-3 py-1.5 border border-slate-300 bg-white text-slate-700 text-[12px] rounded-[3px] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-3 py-1.5 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[3px] cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Saving...' : 'Save as Copy'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function HelpModal() {
  const { helpOpen, projectSlug, architecture, setHelpOpen } = useStudioStore();
  if (!helpOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-[4px] shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="font-display text-[14px] font-semibold text-slate-900">
            Shortcuts &amp; Pico SDK 2.x Reference
          </h3>
          <button type="button" onClick={() => setHelpOpen(false)} className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-[12px] text-slate-700">
          <div>
            <div className="font-semibold text-slate-900 mb-1.5">Keyboard Shortcuts</div>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              <span className="text-slate-500">Ctrl/Cmd + S</span><span>Save schematic &amp; write files</span>
              <span className="text-slate-500">Ctrl/Cmd + Z</span><span>Undo graph change</span>
              <span className="text-slate-500">Ctrl/Cmd + Y</span><span>Redo graph change</span>
              <span className="text-slate-500">Delete / Backspace</span><span>Delete selected block/wire</span>
              <span className="text-slate-500">Double-click PIO block</span><span>Open Visual PIO Studio</span>
            </div>
          </div>

          <div>
            <div className="font-semibold text-slate-900 mb-1.5">Local CLI Build (after Export ZIP)</div>
            <pre className="p-2.5 bg-[#0F172A] text-slate-100 rounded-[3px] font-mono text-[11px] overflow-x-auto">{`unzip ${projectSlug || 'project'}.zip && cd ${projectSlug || 'project'}
export PICO_SDK_PATH=/path/to/pico-sdk
cmake -B build -DPICO_PLATFORM=${architecture}
cmake --build build
picotool load -f build/${projectSlug || 'project'}.uf2`}</pre>
          </div>

          <div>
            <div className="font-semibold text-slate-900 mb-1">Web Serial Telemetry Format</div>
            <p className="text-[11.5px] text-slate-600">
              Generated firmware emits clean <span className="font-mono text-slate-900">Name[GPxx]:value</span> frames every 50ms strictly for ADC and digital GPIO blocks actually wired on your schematic (e.g. <span className="font-mono text-slate-900">ADC_POT[GP26]:2048</span>). The <strong>Live Probe</strong> scope automatically renders analog oscilloscope curves and digital logic lanes to match.
            </p>
          </div>
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="px-3 py-1.5 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[3px] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
