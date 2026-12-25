import { useState } from 'react';
import { FolderOpen, Layers, Plus, Trash2 } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore.ts';

export function PresetsGalleryView() {
  const {
    presetsList,
    projectsList,
    projectSlug,
    loadPresetIntoProject,
    loadProjectBySlug,
    deleteProject,
    setWorkspaceMode,
    setNewProjectOpen,
  } = useStudioStore();

  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [loadingPresetId, setLoadingPresetId] = useState<string | null>(null);
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'simple' | 'intermediate' | 'advance'>('all');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const countByLevel = {
    all: presetsList.length,
    simple: presetsList.filter((p) => (p.difficulty || 'intermediate') === 'simple').length,
    intermediate: presetsList.filter((p) => (p.difficulty || 'intermediate') === 'intermediate').length,
    advance: presetsList.filter((p) => (p.difficulty || 'intermediate') === 'advance').length,
  };

  const filteredPresets =
    difficultyFilter === 'all'
      ? presetsList
      : presetsList.filter((p) => (p.difficulty || 'intermediate') === difficultyFilter);

  const badgeStyle = (level: string) => {
    if (level === 'simple') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (level === 'advance') return 'bg-[#FCE7ED] text-[#881337] border-[#FBCFE8]';
    return 'bg-amber-50 text-amber-800 border-amber-200';
  };

  const handleApplyPreset = async (preset: (typeof presetsList)[number]) => {
    setErrMsg(null);
    setLoadingPresetId(preset.id);
    try {
      await loadPresetIntoProject(preset);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to load preset.');
    } finally {
      setLoadingPresetId(null);
    }
  };

  const handleDelete = async (slug: string) => {
    setErrMsg(null);
    const res = await deleteProject(slug);
    setConfirmDelete(null);
    if (!res.ok) setErrMsg(res.error || 'Failed to delete project.');
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#F8FAFC] p-6">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex items-end justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              RP2350 Reference Presets &amp; Workspace Projects
            </h2>
            <p className="text-[12.5px] text-slate-600 mt-0.5">
              Apply a validated schematic preset or manage projects persisted on disk under <span className="font-mono">./projects/</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNewProjectOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#C51A4A] hover:bg-[#9E143B] text-white text-[12px] font-semibold rounded-[3px] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Project</span>
          </button>
        </div>

        {errMsg && (
          <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-[3px] text-[12px] text-red-800">
            {errMsg}
          </div>
        )}

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11.5px] font-semibold text-slate-500">Built-in Schematic Presets</div>
            <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-[5px]">
              {(
                [
                  { id: 'all', label: `All (${countByLevel.all})` },
                  { id: 'simple', label: `Simple (${countByLevel.simple})` },
                  { id: 'intermediate', label: `Intermediate (${countByLevel.intermediate})` },
                  { id: 'advance', label: `Advance (${countByLevel.advance})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDifficultyFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-[4px] transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    difficultyFilter === tab.id
                      ? 'bg-white text-[#C51A4A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {filteredPresets.map((preset) => {
              const level = preset.difficulty || 'intermediate';
              return (
              <div
                key={preset.id}
                className="bg-white border border-slate-200 rounded-[4px] p-4 flex flex-col justify-between hover:border-[#C51A4A]/60 transition-colors"
              >
                <div>
                  <div className="text-[10.5px] text-slate-500 mb-1.5 flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span className="truncate">{preset.category}</span>
                      <span>·</span>
                      <span className="font-mono shrink-0">{preset.graph.sysClockMhz} MHz</span>
                    </div>
                    <span
                      className={`px-1.5 py-[1px] text-[9.5px] font-semibold uppercase tracking-wide border rounded-[3px] shrink-0 ${badgeStyle(level)}`}
                    >
                      {level}
                    </span>
                  </div>
                  <h3 className="font-mono text-[13px] font-semibold text-slate-900">
                    {preset.name}
                  </h3>
                  <p className="text-[12px] text-slate-600 mt-1.5 leading-relaxed">
                    {preset.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] text-slate-500 tabular-nums">
                    {preset.graph.nodes.length} blocks · {preset.graph.edges.length} nets
                  </span>
                  <button
                    type="button"
                    disabled={loadingPresetId !== null}
                    onClick={() => void handleApplyPreset(preset)}
                    className="flex items-center gap-1 px-2.5 py-1 bg-[#FCE7ED] hover:bg-[#C51A4A] text-[#881337] hover:text-white text-[11px] font-semibold rounded-[3px] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Layers className="w-3 h-3" />
                    <span>{loadingPresetId === preset.id ? 'Loading...' : 'Apply Preset'}</span>
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <div className="text-[11.5px] font-semibold text-slate-500">
            Local Disk Projects (SQLite Registry · ./projects/)
          </div>
          <div className="bg-white border border-slate-200 rounded-[4px] overflow-hidden">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 font-semibold">
                <tr>
                  <th className="px-3 py-2">Project Slug</th>
                  <th className="px-3 py-2">Architecture</th>
                  <th className="px-3 py-2">Graph</th>
                  <th className="px-3 py-2">Last Build</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projectsList.map((proj) => {
                  const isActive = proj.slug === projectSlug;
                  return (
                    <tr key={proj.slug} className={isActive ? 'bg-[#FCE7ED]/35' : 'hover:bg-slate-50'}>
                      <td className="px-3 py-2 font-mono font-medium text-slate-900">
                        {proj.slug}
                        {isActive && <span className="ml-2 font-sans text-[10.5px] text-[#881337]">(active)</span>}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{proj.architecture}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600 tabular-nums">
                        {proj.nodeCount} blocks · {proj.edgeCount} nets
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{proj.lastBuildStatus}</td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await loadProjectBySlug(proj.slug);
                              setWorkspaceMode('schematic');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 bg-white hover:border-[#C51A4A] hover:text-[#881337] rounded-[3px] text-[11px] font-medium cursor-pointer"
                          >
                            <FolderOpen className="w-3 h-3" />
                            <span>Open</span>
                          </button>

                          {confirmDelete === proj.slug ? (
                            <button
                              type="button"
                              onClick={() => void handleDelete(proj.slug)}
                              className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded-[3px] text-[11px] font-semibold cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={projectsList.length <= 1}
                              onClick={() => setConfirmDelete(proj.slug)}
                              className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                              title="Delete project from SQLite and disk"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
