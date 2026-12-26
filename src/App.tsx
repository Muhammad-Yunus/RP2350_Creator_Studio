import { useEffect } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { TopHeaderBar } from './components/TopHeaderBar.tsx';
import { PicoPinoutPanel } from './components/PicoPinoutPanel.tsx';
import { BlockLibraryPanel } from './components/BlockLibraryPanel.tsx';
import { SchematicCanvas } from './components/SchematicCanvas.tsx';
import { BottomTerminalPanel } from './components/BottomTerminalPanel.tsx';
import { RightInspectorPanel } from './components/RightInspectorPanel.tsx';
import { CodeViewerPanel } from './components/CodeViewerPanel.tsx';
import { VisualPioStudio } from './components/VisualPioStudio.tsx';
import { PresetsGalleryView } from './components/PresetsGalleryView.tsx';
import { HelpModal, NewProjectModal, SavePresetCopyModal, SettingsModal } from './components/StudioModals.tsx';
import { useStudioStore } from './store/useStudioStore.ts';

export default function App() {
  const {
    isBootstrapping,
    bootstrapError,
    workspaceMode,
    resources,
    architecture,
    serialConnected,
    dirty,
    selectedNodeId,
    bootstrap,
    saveCurrentProject,
    rotatePinOrientation,
    undo,
    redo,
  } = useStudioStore();

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Global keyboard shortcuts (Ctrl+S, Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z, R to flip GPIO Pin Terminal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.cm-editor'));

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveCurrentProject();
      } else if (!inEditable && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (!inEditable && (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      } else if (
        !inEditable &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'r' &&
        (workspaceMode === 'schematic' || workspaceMode === 'split') &&
        selectedNodeId
      ) {
        const node = useStudioStore.getState().nodes.find((n) => n.id === selectedNodeId);
        if (node?.data.shape === 'pin') {
          e.preventDefault();
          rotatePinOrientation(selectedNodeId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveCurrentProject, rotatePinOrientation, selectedNodeId, workspaceMode, undo, redo]);

  // Guard unsaved changes on tab close
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  if (bootstrapError) {
    return (
      <div className="h-screen w-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-[4px] p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-red-700 font-display font-semibold">
            <AlertCircle className="w-5 h-5" />
            <span>Failed to Load Workspace</span>
          </div>
          <p className="text-[12.5px] font-mono text-slate-700">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => void bootstrap()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[3px] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Connection</span>
          </button>
        </div>
      </div>
    );
  }

  const flashPct = ((resources.estFlashBytes / (4 * 1024 * 1024)) * 100).toFixed(1);
  const sramPct = ((resources.estSramBytes / (520 * 1024)) * 100).toFixed(1);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F8FAFC] text-slate-900">
      <TopHeaderBar />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <PicoPinoutPanel />

        {(workspaceMode === 'schematic' || workspaceMode === 'split') && <BlockLibraryPanel />}

        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {isBootstrapping ? (
              <div className="flex-1 flex items-center justify-center text-[12.5px] font-mono text-slate-500 schematic-canvas-bg">
                Loading RP2350 workspace from SQLite &amp; disk...
              </div>
            ) : (
              <>
                {workspaceMode === 'schematic' && <SchematicCanvas />}

                {workspaceMode === 'split' && (
                  <div className="flex-1 min-w-0 min-h-0 grid grid-cols-1 xl:grid-cols-2 divide-x divide-slate-200">
                    <SchematicCanvas />
                    <CodeViewerPanel />
                  </div>
                )}

                {workspaceMode === 'code' && <CodeViewerPanel />}

                {workspaceMode === 'pio' && <VisualPioStudio />}

                {workspaceMode === 'presets' && <PresetsGalleryView />}
              </>
            )}
          </div>

          <BottomTerminalPanel />
        </main>

        <RightInspectorPanel />
      </div>

      <footer className="h-[26px] px-3 bg-white border-t border-slate-200 flex items-center justify-between text-[10.5px] font-mono text-slate-600 shrink-0 tabular-nums">
        <div className="flex items-center gap-2.5 min-w-0 truncate">
          <span>
            Est. Flash: <strong className="text-slate-900">{resources.estFlashBytes.toLocaleString()} B</strong> ({flashPct}%), SRAM:{' '}
            <strong className="text-slate-900">{resources.estSramBytes.toLocaleString()} B</strong> ({sramPct}%)
          </span>
          <span className="hidden md:inline text-slate-300">|</span>
          <span className="hidden md:inline text-slate-600">
            {serialConnected ? 'Ready — Pico 2 connected via Web Serial' : 'Ready — connect Pico 2 via Web Serial'}
          </span>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span>backend: {architecture === 'rp2350-riscv' ? 'pico-sdk (riscv)' : 'pico-sdk (arm-m33)'}</span>
          <span className="text-slate-300">|</span>
          <span>16px Orthogonal Grid</span>
        </div>
      </footer>

      <SettingsModal />
      <NewProjectModal />
      <SavePresetCopyModal />
      <HelpModal />
    </div>
  );
}
