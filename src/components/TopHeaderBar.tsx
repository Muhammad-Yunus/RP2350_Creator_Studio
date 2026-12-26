import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Columns2,
  Cpu,
  Download,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Hammer,
  LayoutGrid,
  Redo2,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Undo2,
  Workflow,
  Wrench,
  Zap,
} from 'lucide-react';
import { useStudioStore, type WorkspaceMode } from '../store/useStudioStore.ts';

function RpiLogoMark() {
  return (
    <svg
      role="img"
      viewBox="0 0 24 24"
      className="w-[30px] h-[30px] shrink-0 fill-white"
      aria-label="Raspberry Pi logo"
    >
      <path d="m19.8955 10.8961-.1726-.3028c.0068-2.1746-1.0022-3.061-2.1788-3.7348.356-.0938.7237-.1711.8245-.6182.6118-.1566.7397-.4398.8011-.7398.16-.1066.6955-.4061.6394-.9211.2998-.2069.4669-.4725.3819-.8487.3222-.3515.407-.6419.2702-.9096.3868-.4805.2152-.7295.05-.9817.2897-.5254.0341-1.0887-.7758-.9944-.3221-.4733-1.0244-.3659-1.133-.3637-.1215-.1519-.2819-.2821-.7755-.219-.3197-.2851-.6771-.2364-1.0458-.0964-.4378-.3403-.7275-.0675-1.0584.0356-.53-.1706-.6513.0631-.9117.1583-.5781-.1203-.7538.1416-1.0309.4182l-.3224-.0063c-.8719.5061-1.305 1.5366-1.4585 2.0664-.1536-.5299-.5858-1.5604-1.4575-2.0664l-.3223.0063C9.942.5014 9.7663.2394 9.1883.3597 8.9279.2646 8.807.0309 8.2766.2015c-.2172-.0677-.417-.2084-.6522-.2012l.0004.0002C7.5017.0041 7.369.049 7.2185.166c-.3688-.1401-.7262-.1887-1.0459.0964-.4936-.0631-.654.0671-.7756.219C5.2887.4791 4.5862.3717 4.264.845c-.8096-.0943-1.0655.4691-.7756.9944-.1653.2521-.3366.5013.05.9819-.1367.2677-.0519.5581.2703.9096-.085.3763.0822.6418.3819.8487-.0561.515.4795.8144.6394.9211.0614.3001.1894.5832.8011.7398.1008.4472.4685.5244.8245.6183-1.1766.6737-2.1856 1.56-2.1788 3.7348l-.1724.3028c-1.3491.8082-2.5629 3.4056-.6648 5.5167.124.6609.3319 1.1355.5171 1.6609.2769 2.117 2.0841 3.1082 2.5608 3.2255.6984.524 1.4423 1.0212 2.449 1.3696.949.964 1.977 1.3314 3.0107 1.3308.0152 0 .0306.0002.0457 0 1.0337.0006 2.0618-.3668 3.0107-1.3308 1.0067-.3483 1.7506-.8456 2.4491-1.3696.4766-.1173 2.2838-1.1085 2.5607-3.2255.1851-.5253.3931-1 .517-1.6609 1.8981-2.1113.6843-4.7089-.6649-5.517zm-1.0386-.3715c-.0704.8759-4.6354-3.0504-3.8472-3.1808 2.1391-.3558 3.9191.896 3.8472 3.1808zm-2.0155 4.3649c-1.1481.7409-2.8025.2626-3.6953-1.0681-.8928-1.3306-.6858-3.0101.4623-3.7509 1.1481-.7409 2.8025-.2627 3.6953 1.068.8927 1.3307.6858 3.0101-.4623 3.751zM13.6591 1.3721c.0396.1967.0843.321.1354.3577.2537-.272.4611-.5506.7878-.8123.0011.1537-.0776.3205.1169.4425.1752-.2356.4119-.4459.7263-.6244-.1514.2611-.026.3404.0554.4486.24-.2059.4681-.4144.9109-.5759-.121.1474-.2902.2914-.1108.4607.2473-.1544.496-.3086 1.0833-.4183-.1323.1475-.4059.295-.2401.4426.3104-.1186.6539-.2047 1.034-.2546-.182.1496-.3337.2963-.1846.4122.3323-.1022.7899-.2398 1.2372-.1212l-.2832.2849c-.0314.0382.6623.0297 1.1202.0364-.167.2321-.3375.4562-.437.8548.0454.0459.2723.0204.4862 0-.2194.4618-.6004.5783-.6893.776.134.1015.32.075.5232.006-.158.3254-.4892.5484-.7509.8123.0662.047.1818.075.4555.0425-.2418.257-.5339.492-.8802.7032.0614.0708.2722.0681.4678.0727-.3136.3069-.7173.466-1.0955.6668.1885.1288.3234.0988.4678.097-.2676.2198-.7225.3342-1.1448.4668.0803.1249.1607.1589.3324.194-.447.2473-1.0873.1343-1.2679.2607.0435.1243.1665.2053.3139.2728-.7197.0418-2.6879-.0262-3.0652-1.5156.7367-.8094 2.0813-1.7593 4.394-2.934-1.7994.6022-3.4229 1.405-4.7817 2.5096-1.5978-.7436-.4965-2.6197.283-3.3645zm-1.6126 5.3718c1.1329-.0123 2.5356.8325 2.53 1.6286-.005.7027-.9851 1.2715-2.5213 1.2607-1.5043-.0177-2.5172-.7148-2.5137-1.3957.003-.5603 1.2282-1.5263 2.505-1.4936zm-5.7646-.6006c.1717-.0351.252-.0692.3323-.194-.4223-.1327-.8772-.247-1.1448-.4668.1444.0018.2792.0318.4678-.097-.3783-.2008-.782-.3599-1.0956-.6668.1955-.0048.4064-.002.4677-.0728-.3462-.2113-.6383-.4463-.8801-.7033.2738.0325.3893.0045.4555-.0425-.2617-.264-.593-.487-.7509-.8123.2032.069.3892.0954.5232-.006-.089-.1977-.47-.3142-.6894-.776.214.0204.4409.0459.4863 0-.0994-.3985-.2698-.6226-.4369-.8547.4579-.0067 1.1516.0018 1.1202-.0364l-.2831-.2849c.4472-.1186.9049.019 1.2371.1213.1492-.1159-.0026-.2626-.1847-.4123.3801.05.7236.1361 1.034.2547.1659-.1476-.1076-.2951-.24-.4426.5872.1097.8361.2639 1.0833.4183.1794-.1694.0103-.3133-.1108-.4607.4428.1615.6709.37.911.5759.0814-.1082.2068-.1875.0554-.4486.3143.1785.5511.3888.7263.6244.1945-.122.1159-.2888.1169-.4426.3267.2618.534.5404.7879.8124.0511-.0366.0959-.161.1354-.3577.7794.7448 1.8807 2.6208.2831 3.3646-1.3589-1.1039-2.9817-1.9064-4.78-2.5086 2.3115 1.174 3.6556 2.1239 4.392 2.9328-.3773 1.4895-2.3455 1.5575-3.0651 1.5157.1473-.0676.2703-.1485.3139-.2728-.1806-.1264-.8209-.0134-1.2679-.2607zm2.8175 1.1334c.7881.1304-3.7769 4.0567-3.8472 3.1809-.0719-2.2846 1.7079-3.5367 3.8472-3.1809zm-4.847 8.7567c-1.1094-.8789-1.4668-3.4529.5901-4.6097 1.2394-.3273.4184 5.051-.5901 4.6097zm4.2656 4.5989c-.6257.3719-2.1452.2187-3.2252-1.3095-.7283-1.2823-.6345-2.5872-.123-2.9705.7648-.4589 1.9464.1609 2.8559 1.2003.7923.9405 1.1536 2.5927.4923 3.0797zm-1.2415-5.6086c-1.1481-.7409-1.3551-2.4203-.4623-3.7511.8928-1.3307 2.5472-1.8089 3.6952-1.068 1.1481.7409 1.3551 2.4203.4623 3.7509-.8926 1.3308-2.5471 1.809-3.6952 1.0682zm4.7948 8.2279c-1.3763.0584-2.7258-1.1105-2.7081-1.5157-.0206-.594 1.6758-1.0578 2.782-1.0306 1.1131-.0479 2.6068.3531 2.6097.8851.0184.5166-1.3547 1.6838-2.6836 1.6612zm2.7584-5.8578c.0081 1.3899-1.226 2.5225-2.7562 2.5299-1.5302.0073-2.7773-1.1135-2.7854-2.5033v-.0265c-.008-1.3899 1.2259-2.5226 2.7562-2.5299 1.5302-.0073 2.7773 1.1134 2.7853 2.5033a.7794.7794 0 0 1 .0001.0265zm3.855 2.0029c-1.186 1.6208-2.7916 1.684-3.3896 1.2325-.6255-.5811-.148-2.3854.7094-3.3747v-.0003c.9812-1.0912 2.0302-1.8037 2.7609-1.2469.4919.4828.7805 2.3008-.0807 3.3894zm1.0724-3.4301c-1.0086.4413-1.8298-4.9372-.5901-4.61 2.0568 1.1569 1.6994 3.731.5901 4.61zm-.0256-8.3279h.2985v-.5304h.2986c.1502 0 .2053.0624.2262.2052.0152.1088.0113.2395.0477.3253h.2984c-.0533-.0763-.0515-.2358-.0571-.3213-.0097-.1373-.0513-.2796-.1977-.3176v-.0037c.1502-.061.2149-.1807.2149-.341 0-.2048-.1539-.3738-.3974-.3738h-.732v1.3573zm.2985-1.1255h.3269c.1333 0 .2054.0573.2054.188 0 .1369-.0721.1942-.2054.1942H20.03v-.3822zm-1.0337.4633c0 .7009.5682 1.2694 1.2695 1.2694s1.2695-.5684 1.2695-1.2694c0-.7013-.5683-1.2697-1.2695-1.2697-.7013 0-1.2695.5684-1.2695 1.2697zm2.3275 0c0 .5845-.4737 1.058-1.058 1.058s-1.058-.4735-1.058-1.058c0-.5849.4737-1.058 1.058-1.058s1.058.4731 1.058 1.058z" />
    </svg>
  );
}

const MODE_TABS: Array<{ id: WorkspaceMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'schematic', label: 'Schematic', icon: Workflow },
  { id: 'split', label: 'Split', icon: Columns2 },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'pio', label: 'PIO Assembly', icon: FileCode2 },
  { id: 'presets', label: 'Presets', icon: LayoutGrid },
];

export function TopHeaderBar() {
  const {
    projectSlug,
    projectName,
    activePresetId,
    architecture,
    dirty,
    workspaceMode,
    isBuilding,
    isFlashing,
    uf2Available,
    historyPast,
    historyFuture,
    projectsList,
    setWorkspaceMode,
    setArchitecture,
    setSettingsOpen,
    setNewProjectOpen,
    setHelpOpen,
    saveCurrentProject,
    loadProjectBySlug,
    deleteSelected,
    undo,
    redo,
    runBuild,
    runFlash,
    fetchToolchain,
    addSystemLog,
    setBottomTab,
    recomputeAnalysis,
    bottomPanelCollapsed,
    setBottomPanelCollapsed,
  } = useStudioStore();

  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleExportZip = async () => {
    if (!projectSlug) return;
    const ok = await saveCurrentProject();
    if (!ok) {
      setOpenMenu(null);
      return;
    }
    const url = `/api/projects/${encodeURIComponent(projectSlug)}/export.zip`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectSlug}.zip`;
    a.click();
    addSystemLog('success', `Exported Pico SDK 2.x archive: ${projectSlug}.zip`, 'export');
    setOpenMenu(null);
  };

  const handleDownloadUf2 = () => {
    if (!uf2Available || !projectSlug) return;
    const url = `/api/projects/${encodeURIComponent(projectSlug)}/firmware.uf2`;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectSlug}.uf2`;
    a.click();
    addSystemLog('info', `Downloaded compiled firmware: ${projectSlug}.uf2`, 'flash');
    setOpenMenu(null);
  };

  return (
    <header
      ref={menuRef}
      className="h-[58px] bg-[#C51A4A] text-white flex items-center justify-between gap-3 px-3.5 border-b border-[#9E143B] shrink-0 select-none z-40 shadow-[0_1px_3px_rgba(15,23,42,0.14)]"
    >
      {/* Left: Logo + Project Title + Classic Menus */}
      <div className="flex items-center gap-2.5 min-w-0 shrink">
        <RpiLogoMark />
        <div className="min-w-0 leading-[1.2]">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-[14px] font-bold tracking-tight whitespace-nowrap">
              RP2350 Creator Studio
            </span>
          </div>
          <div className="flex items-center gap-2 text-[12px] text-white/95">
            <span className="font-mono text-[11px] text-white/85 truncate max-w-[200px] hidden xl:inline">
              {activePresetId ? 'preset' : 'project'}: {projectName || '—'}
              {dirty ? ' *' : ''}
            </span>
            <span className="text-white/40 hidden xl:inline">|</span>
            <nav className="flex items-center gap-1 text-[12.5px] font-medium text-white/95 relative">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
                  className={`px-1.5 py-0.5 rounded-[4px] hover:bg-white/15 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    openMenu === 'file' ? 'bg-white/20 text-white' : ''
                  }`}
                >
                  File
                </button>
                {openMenu === 'file' && (
                  <div className="absolute left-0 top-7 w-60 bg-white text-slate-800 border border-slate-200 rounded-[6px] shadow-xl py-1.5 z-50 text-[12.5px] font-normal">
                    <button
                      type="button"
                      onClick={() => { setNewProjectOpen(true); setOpenMenu(null); }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] hover:text-[#881337] flex items-center gap-2.5 cursor-pointer"
                    >
                      <FilePlus2 className="w-4 h-4 text-[#C51A4A] shrink-0" />
                      <span>New Project...</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { void saveCurrentProject(); setOpenMenu(null); }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] hover:text-[#881337] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Save className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>{activePresetId ? 'Save As Project Copy...' : 'Save Schematic'}</span>
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-400">Ctrl+S</span>
                    </button>
                    {projectsList.length > 0 && (
                      <>
                        <div className="border-t border-slate-200 my-1.5" />
                        <div className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                          Open Project
                        </div>
                        <div className="max-h-64 overflow-y-auto">
                          {projectsList.map((p) => (
                            <button
                              key={p.slug}
                              type="button"
                              onClick={() => { void loadProjectBySlug(p.slug); setOpenMenu(null); }}
                              className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] hover:text-[#881337] flex items-center gap-2.5 font-mono text-[11.5px] cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{p.slug}</span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}
                  className={`px-1.5 py-0.5 rounded-[4px] hover:bg-white/15 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    openMenu === 'edit' ? 'bg-white/20 text-white' : ''
                  }`}
                >
                  Edit
                </button>
                {openMenu === 'edit' && (
                  <div className="absolute left-0 top-7 w-52 bg-white text-slate-800 border border-slate-200 rounded-[6px] shadow-xl py-1.5 z-50 text-[12.5px] font-normal">
                    <button
                      type="button"
                      disabled={historyPast.length === 0}
                      onClick={() => { undo(); setOpenMenu(null); }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] hover:text-[#881337] disabled:text-slate-300 disabled:hover:bg-transparent flex items-center justify-between gap-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span className="flex items-center gap-2.5">
                        <Undo2 className="w-4 h-4 shrink-0" />
                        <span>Undo</span>
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-400">Ctrl+Z</span>
                    </button>
                    <button
                      type="button"
                      disabled={historyFuture.length === 0}
                      onClick={() => { redo(); setOpenMenu(null); }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] hover:text-[#881337] disabled:text-slate-300 disabled:hover:bg-transparent flex items-center justify-between gap-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span className="flex items-center gap-2.5">
                        <Redo2 className="w-4 h-4 shrink-0" />
                        <span>Redo</span>
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-400">Ctrl+Y</span>
                    </button>
                    <div className="border-t border-slate-200 my-1.5" />
                    <button
                      type="button"
                      onClick={() => { deleteSelected(); setOpenMenu(null); }}
                      className="w-full text-left px-3 py-1.5 hover:bg-red-50 hover:text-red-700 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Trash2 className="w-4 h-4 text-red-500 shrink-0" />
                        <span>Delete Block</span>
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-400">Del</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'board' ? null : 'board')}
                  className={`px-1.5 py-0.5 rounded-[4px] hover:bg-white/15 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    openMenu === 'board' ? 'bg-white/20 text-white' : ''
                  }`}
                >
                  Board
                </button>
                {openMenu === 'board' && (
                  <div className="absolute left-0 top-7 w-60 bg-white text-slate-800 border border-slate-200 rounded-[6px] shadow-xl py-1.5 z-50 text-[12.5px] font-normal">
                    <button
                      type="button"
                      onClick={() => { setArchitecture('rp2350-arm-s'); setOpenMenu(null); }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] flex items-center justify-between gap-2 cursor-pointer ${
                        architecture === 'rp2350-arm-s' ? 'font-semibold text-[#881337]' : ''
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Cpu className="w-4 h-4 text-[#C51A4A] shrink-0" />
                        <span>Pico 2 · ARM Cortex-M33</span>
                      </span>
                      {architecture === 'rp2350-arm-s' && <Check className="w-3.5 h-3.5 text-[#C51A4A] shrink-0" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setArchitecture('rp2350-riscv'); setOpenMenu(null); }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] flex items-center justify-between gap-2 cursor-pointer ${
                        architecture === 'rp2350-riscv' ? 'font-semibold text-[#1E3A8A]' : ''
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Cpu className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Pico 2 · RISC-V Hazard3</span>
                      </span>
                      {architecture === 'rp2350-riscv' && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                    </button>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'tools' ? null : 'tools')}
                  className={`px-1.5 py-0.5 rounded-[4px] hover:bg-white/15 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    openMenu === 'tools' ? 'bg-white/20 text-white' : ''
                  }`}
                >
                  Tools
                </button>
                {openMenu === 'tools' && (
                  <div className="absolute left-0 top-7 w-60 bg-white text-slate-800 border border-slate-200 rounded-[6px] shadow-xl py-1.5 z-50 text-[12.5px] font-normal">
                    <button
                      type="button"
                      onClick={() => { void fetchToolchain(); setSettingsOpen(true); setOpenMenu(null); }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] hover:text-[#881337] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Wrench className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>Toolchain &amp; Disk Check</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        recomputeAnalysis();
                        setBottomTab('problems');
                        if (bottomPanelCollapsed) setBottomPanelCollapsed(false);
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] hover:text-[#881337] flex items-center gap-2.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Run DRC &amp; PIO Check</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="px-1.5 py-0.5 rounded-[4px] hover:bg-white/15 hover:text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Help
              </button>
            </nav>
          </div>
        </div>
      </div>

      {/* Center: Segmented Mode Switcher */}
      <div className="h-[28px] flex items-center bg-white rounded-[6px] overflow-hidden shadow-[0_1px_4px_rgba(15,23,42,0.12)] shrink-0">
        {MODE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = workspaceMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceMode(tab.id)}
              className={`h-full flex items-center gap-1.5 px-3 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#FCE7ED] text-[#C51A4A] font-semibold'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#C51A4A]' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Non-Duplicate Primary Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="relative h-[28px] flex items-center bg-white text-[#C51A4A] rounded-[6px] overflow-hidden shadow-[0_1px_4px_rgba(15,23,42,0.12)]">
          <button
            type="button"
            disabled={isBuilding || !projectSlug}
            onClick={() => void runBuild()}
            className="h-full flex items-center gap-1.5 px-3 text-[11.5px] font-semibold hover:bg-[#FCE7ED] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <Hammer className="w-3.5 h-3.5" />
            <span>{isBuilding ? 'Building...' : 'Build'}</span>
          </button>
          <button
            type="button"
            aria-label="Build target options"
            onClick={() => setOpenMenu(openMenu === 'build' ? null : 'build')}
            className="h-full flex items-center justify-center px-2 border-l border-slate-200 hover:bg-[#FCE7ED] text-slate-600 cursor-pointer"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          {openMenu === 'build' && (
            <div className="fixed right-44 top-14 w-56 bg-white text-slate-800 border border-slate-200 rounded-[6px] shadow-lg py-1 z-50 text-[12px]">
              <button
                type="button"
                onClick={() => { setArchitecture('rp2350-arm-s'); void runBuild(); setOpenMenu(null); }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] flex items-center gap-2 cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5 text-[#C51A4A]" /> Build ARM Cortex-M33
              </button>
              <button
                type="button"
                onClick={() => { setArchitecture('rp2350-riscv'); void runBuild(); setOpenMenu(null); }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] flex items-center gap-2 cursor-pointer"
              >
                <Cpu className="w-3.5 h-3.5 text-blue-600" /> Build RISC-V Hazard3
              </button>
              <div className="border-t border-slate-200 my-1" />
              <button
                type="button"
                onClick={() => { void fetchToolchain(); setSettingsOpen(true); setOpenMenu(null); }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] flex items-center gap-2 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 text-slate-500" /> Check Toolchain Status
              </button>
            </div>
          )}
        </div>

        <div className="relative h-[28px] flex items-center bg-white text-slate-800 rounded-[6px] overflow-hidden shadow-[0_1px_4px_rgba(15,23,42,0.12)]">
          <button
            type="button"
            disabled={isFlashing || !projectSlug}
            onClick={() => void runFlash()}
            className="h-full flex items-center gap-1.5 px-3 text-[11.5px] font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            title="Flash compiled .uf2 directly to Pico 2 (picotool or auto BOOTSEL drive)"
          >
            <Zap className="w-3.5 h-3.5 text-[#C51A4A]" />
            <span>{isFlashing ? 'Flashing...' : 'Flash'}</span>
          </button>
          <button
            type="button"
            aria-label="Flash options"
            onClick={() => setOpenMenu(openMenu === 'flash' ? null : 'flash')}
            className="h-full flex items-center justify-center px-1.5 border-l border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          {openMenu === 'flash' && (
            <div className="fixed right-20 top-14 w-56 bg-white text-slate-800 border border-slate-200 rounded-[6px] shadow-lg py-1 z-50 text-[12px]">
              <button
                type="button"
                disabled={isFlashing || !projectSlug}
                onClick={() => { void runFlash(); setOpenMenu(null); }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5 text-[#C51A4A]" /> Flash Pico 2
              </button>
              <button
                type="button"
                disabled={!uf2Available || !projectSlug}
                onClick={handleDownloadUf2}
                className="w-full text-left px-3 py-1.5 hover:bg-[#FCE7ED] flex items-center gap-2 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" /> Download .uf2
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={!projectSlug}
          onClick={() => void handleExportZip()}
          className="w-[28px] h-[28px] flex items-center justify-center bg-white text-slate-700 hover:bg-slate-100 rounded-[6px] shadow-[0_1px_4px_rgba(15,23,42,0.12)] cursor-pointer disabled:opacity-60"
          title="Export Pico SDK 2.x Project ZIP"
          aria-label="Export ZIP"
        >
          <Download className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => { void fetchToolchain(); setSettingsOpen(true); }}
          className="w-[28px] h-[28px] flex items-center justify-center bg-white text-slate-700 hover:bg-slate-100 rounded-[6px] shadow-[0_1px_4px_rgba(15,23,42,0.12)] cursor-pointer"
          title="Toolchain & Project Settings"
          aria-label="Settings"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
