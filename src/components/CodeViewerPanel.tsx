import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Save,
} from 'lucide-react';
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

interface FileEntry {
  key: string;
  label: string;
  content: string;
}

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  file?: FileEntry;
  children: TreeNode[];
}

function buildFileTree(files: FileEntry[]): TreeNode[] {
  const root: TreeNode[] = [];

  for (const file of files) {
    const parts = file.label.split('/').filter(Boolean);
    let level = root;
    let currentPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      if (isLast) {
        level.push({
          name: part,
          path: currentPath,
          isDir: false,
          file,
          children: [],
        });
      } else {
        let dir = level.find((n) => n.isDir && n.name === part);
        if (!dir) {
          dir = {
            name: part,
            path: currentPath,
            isDir: true,
            children: [],
          };
          level.push(dir);
        }
        level = dir.children;
      }
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.isDir) sortNodes(node.children);
    }
    return nodes;
  };

  return sortNodes(root);
}

function renderFileIcon(filename: string, isActive: boolean) {
  if (filename.endsWith('.pio')) {
    return <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#C51A4A]' : 'text-emerald-600'}`} />;
  }
  if (filename.endsWith('.txt') || filename.endsWith('.cmake')) {
    return <FileText className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#C51A4A]' : 'text-slate-500'}`} />;
  }
  if (filename.endsWith('.h')) {
    return <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#C51A4A]' : 'text-sky-600'}`} />;
  }
  return <FileCode2 className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#C51A4A]' : 'text-slate-500'}`} />;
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

  const fileTabs = useMemo<FileEntry[]>(() => {
    const tabs: FileEntry[] = [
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

  const fileTree = useMemo(() => buildFileTree(fileTabs), [fileTabs]);

  const [activeKey, setActiveKey] = useState('main.c');
  const [copied, setCopied] = useState(false);
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [treeCollapsed, setTreeCollapsed] = useState(false);
  const [treeWidth, setTreeWidth] = useState(208);

  const activeFile = fileTabs.find((f) => f.key === activeKey) || fileTabs[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = treeWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(148, Math.min(340, startWidth + (ev.clientX - startX)));
      setTreeWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const renderTreeNodes = (items: TreeNode[], depth: number) =>
    items.map((node) => {
      if (node.isDir) {
        const isOpen = !collapsedDirs[node.path];
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full flex items-center gap-1.5 pr-2 py-1 text-[11px] font-mono text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer select-none"
              title={node.path}
            >
              {isOpen ? (
                <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" />
              ) : (
                <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500" />
              )}
              <span className="truncate font-medium">{node.name}</span>
            </button>
            {isOpen && (
              <div className="relative">
                {renderTreeNodes(node.children, depth + 1)}
              </div>
            )}
          </div>
        );
      }

      const file = node.file!;
      const isActive = activeFile.key === file.key;
      return (
        <button
          key={file.key}
          type="button"
          onClick={() => setActiveKey(file.key)}
          style={{ paddingLeft: `${22 + depth * 12}px` }}
          className={`w-full flex items-center gap-1.5 pr-2 py-1 text-[11px] font-mono border-l-2 transition-colors cursor-pointer text-left ${
            isActive
              ? 'bg-[#FFF1F2] text-[#881337] border-[#C51A4A] font-semibold'
              : 'bg-transparent text-slate-600 border-transparent hover:bg-slate-200/50 hover:text-slate-900'
          }`}
          title={file.label}
        >
          {renderFileIcon(node.name, isActive)}
          <span className="truncate">{node.name}</span>
        </button>
      );
    });

  const pathParts = activeFile.label.split('/');

  return (
    <div className="flex-1 h-full flex flex-col bg-white overflow-hidden">
      {/* Top Toolbar: Toggle + Active File Breadcrumb + Actions */}
      <div className="h-[36px] border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 px-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setTreeCollapsed((v) => !v)}
            title={treeCollapsed ? 'Show file explorer' : 'Hide file explorer'}
            className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-[2px] shrink-0 cursor-pointer"
          >
            {treeCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
          </button>
          <div className="flex items-center gap-1 text-[11px] font-mono text-slate-600 min-w-0 overflow-hidden">
            {renderFileIcon(pathParts[pathParts.length - 1], true)}
            {pathParts.map((part, idx) => (
              <span key={`${part}-${idx}`} className="flex items-center gap-1 min-w-0">
                {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />}
                <span
                  className={`truncate ${
                    idx === pathParts.length - 1 ? 'text-[#881337] font-semibold' : 'text-slate-500'
                  }`}
                >
                  {part}
                </span>
              </span>
            ))}
          </div>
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

      {/* Main Split: Left Directory Tree + CodeMirror Editor */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {!treeCollapsed && (
          <aside
            style={{ width: `${treeWidth}px` }}
            className="relative h-full bg-[#F8FAFC] border-r border-slate-200 flex flex-col shrink-0 select-none"
          >
            <div className="h-[26px] px-2.5 flex items-center justify-between border-b border-slate-200/80 shrink-0">
              <span className="text-[10px] font-bold tracking-wider uppercase text-slate-500 truncate">
                {projectSlug || 'Files'}
              </span>
              <span className="text-[10px] font-mono text-slate-400">{fileTabs.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto overflow-x-hidden py-1">
              {renderTreeNodes(fileTree, 0)}
            </div>
            {/* Drag Resize Handle */}
            <div
              onMouseDown={startResize}
              onDoubleClick={() => setTreeWidth(208)}
              title="Drag to resize file explorer (double-click to reset)"
              className="absolute top-0 right-[-2px] w-[5px] h-full cursor-col-resize hover:bg-[#C51A4A]/30 transition-colors z-10"
            />
          </aside>
        )}

        <div className="flex-1 min-w-0 min-h-0">
          <CodeMirrorSurface value={activeFile.content} readOnly />
        </div>
      </div>
    </div>
  );
}
