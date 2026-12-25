import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { Check, Copy, FileCode2, Save } from 'lucide-react';
import { generateProjectFiles } from '../../shared/codegen.ts';
import { useStudioStore } from '../store/useStudioStore.ts';

interface CodeEditorProps {
  value: string;
  readOnly?: boolean;
  onChange?: (val: string) => void;
}

export function CodeMirrorSurface({ value, readOnly = false, onChange }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!hostRef.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        keymap.of(defaultKeymap),
        cpp(),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        EditorState.readOnly.of(readOnly),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && onChangeRef.current) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
        EditorView.theme({
          '&': { height: '100%', backgroundColor: '#FFFFFF', color: '#0F172A' },
          '.cm-gutters': { backgroundColor: '#F8FAFC', color: '#94A3B8', borderRight: '1px solid #E2E8F0' },
          '.cm-activeLine': { backgroundColor: '#F8FAFC' },
          '.cm-content': { padding: '8px 0' },
        }),
      ],
    });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={hostRef} className="w-full h-full overflow-hidden" />;
}

export function CodeViewerPanel() {
  const {
    nodes,
    edges,
    projectSlug,
    projectName,
    projectDescription,
    architecture,
    sysClockMhz,
    enableUsbStdio,
    enableUartStdio,
    saveCurrentProject,
    isSaving,
  } = useStudioStore();

  const generated = useMemo(
    () =>
      generateProjectFiles({
        id: projectSlug,
        slug: projectSlug,
        name: projectName,
        description: projectDescription,
        architecture,
        sysClockMhz,
        enableUsbStdio,
        enableUartStdio,
        nodes,
        edges,
        updatedAt: '',
      }),
    [nodes, edges, projectSlug, projectName, projectDescription, architecture, sysClockMhz, enableUsbStdio, enableUartStdio]
  );

  const fileTabs = useMemo(() => {
    const tabs: Array<{ key: string; label: string; content: string }> = [
      { key: 'main.c', label: 'src/main.c', content: generated.mainC },
      { key: 'schematic_init.h', label: 'src/schematic_init.h', content: generated.schematicInitH },
      { key: 'peripherals.c', label: 'src/generated/peripherals.c', content: generated.peripheralsC },
      { key: 'CMakeLists.txt', label: 'CMakeLists.txt', content: generated.cmakeLists },
    ];
    for (const pf of generated.pioFiles) {
      tabs.push({ key: `pio/${pf.filename}`, label: `pio/${pf.filename}`, content: pf.content });
    }
    return tabs;
  }, [generated]);

  const [activeKey, setActiveKey] = useState('main.c');
  const [copied, setCopied] = useState(false);

  const activeFile = fileTabs.find((f) => f.key === activeKey) || fileTabs[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-white overflow-hidden">
      {/* File Tab Strip */}
      <div className="h-[36px] border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 px-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-0.5 min-w-0">
          {fileTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveKey(tab.key)}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono rounded-[2px] border whitespace-nowrap shrink-0 cursor-pointer ${
                activeFile.key === tab.key
                  ? 'bg-white text-[#881337] border-slate-300 font-semibold'
                  : 'bg-transparent text-slate-600 border-transparent hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              <FileCode2 className="w-3 h-3 shrink-0" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex items-center gap-1 px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-[2px] text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void saveCurrentProject()}
            className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#C51A4A] hover:bg-[#9E143B] text-white rounded-[2px] cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3 h-3" />
            <span>Write to Disk</span>
          </button>
        </div>
      </div>

      {/* CodeMirror Surface */}
      <div className="flex-1 min-h-0">
        <CodeMirrorSurface value={activeFile.content} readOnly />
      </div>
    </div>
  );
}
