import React, { useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  Clock,
  Code,
  Cpu,
  Flag,
  Grid2x2,
  MapPin,
  Monitor,
  Radio,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Thermometer,
  Triangle,
  Usb,
  Waves,
  Zap,
} from 'lucide-react';
import { BLOCK_CATALOG, BLOCK_CATEGORIES, type CatalogItem } from '../../shared/catalog.ts';
import { useStudioStore } from '../store/useStudioStore.ts';

function CatalogIcon({ iconKey }: { iconKey: string }) {
  const cls = 'w-3.5 h-3.5 text-slate-500 shrink-0';
  switch (iconKey) {
    case 'clock': return <Clock className={cls} />;
    case 'cpu': return <Cpu className={cls} />;
    case 'reset': return <RotateCcw className={cls} />;
    case 'shield': return <Shield className={cls} />;
    case 'pio': return <Cpu className="w-3.5 h-3.5 text-[#059669] shrink-0" />;
    case 'code': return <Code className="w-3.5 h-3.5 text-[#059669] shrink-0" />;
    case 'swap': return <ArrowLeftRight className={cls} />;
    case 'spark': return <Sparkles className="w-3.5 h-3.5 text-[#059669] shrink-0" />;
    case 'radio': return <Radio className={cls} />;
    case 'wave': return <Waves className={cls} />;
    case 'monitor': return <Monitor className="w-3.5 h-3.5 text-[#7C3AED] shrink-0" />;
    case 'usb': return <Usb className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />;
    case 'activity': return <Activity className="w-3.5 h-3.5 text-[#D97706] shrink-0" />;
    case 'grid': return <Grid2x2 className={cls} />;
    case 'sliders': return <SlidersHorizontal className={cls} />;
    case 'triangle': return <Triangle className="w-3.5 h-3.5 text-[#D97706] shrink-0" />;
    case 'therm': return <Thermometer className="w-3.5 h-3.5 text-[#D97706] shrink-0" />;
    case 'bolt': return <Zap className="w-3.5 h-3.5 text-[#D97706] shrink-0" />;
    case 'pin': return <MapPin className="w-3.5 h-3.5 text-[#10B981] shrink-0" />;
    case 'flag': return <Flag className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />;
    default: return <SlidersHorizontal className={cls} />;
  }
}

export function BlockLibraryPanel() {
  const { searchQuery, setSearchQuery, addNodeFromCatalog } = useStudioStore();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const q = searchQuery.trim().toLowerCase();

  const onDragStart = (e: React.DragEvent, item: CatalogItem) => {
    e.dataTransfer.setData('application/rp2350-block', item.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  return (
    <aside className="w-[208px] bg-white border-r border-slate-200 flex flex-col shrink-0 overflow-hidden">
      <div className="px-3 pt-3 pb-2.5 shrink-0">
        <div className="text-[11px] font-display font-bold tracking-wider uppercase text-slate-700 mb-2">
          Block Library ({BLOCK_CATALOG.length})
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search components..."
            className="w-full pl-8 pr-2.5 py-1.5 text-[11.5px] bg-white border border-slate-200 rounded-[6px] focus:outline-none focus:border-[#C51A4A] transition-colors shadow-[0_1px_1px_rgba(15,23,42,0.03)]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-1.5 pb-2">
        {BLOCK_CATEGORIES.map((category) => {
          const items = BLOCK_CATALOG.filter(
            (item) =>
              item.category === category &&
              (!q ||
                item.label.toLowerCase().includes(q) ||
                item.description.toLowerCase().includes(q) ||
                item.category.toLowerCase().includes(q))
          );
          if (items.length === 0) return null;
          const isCollapsed = collapsed[category] && !q;

          return (
            <div key={category} className="mb-1.5">
              <button
                type="button"
                onClick={() => setCollapsed((prev) => ({ ...prev, [category]: !prev[category] }))}
                className="w-full px-1.5 py-1 flex items-center gap-1 text-[10px] font-bold tracking-wide uppercase text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3 h-3 shrink-0 text-slate-500" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0 text-slate-500" />
                )}
                <span className="truncate">{category}</span>
              </button>

              {!isCollapsed && (
                <div className="space-y-0.5 pl-1">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      draggable
                      onDragStart={(e) => onDragStart(e, item)}
                      onClick={() => addNodeFromCatalog(item)}
                      title={`${item.description} — Click or drag to schematic`}
                      className="w-full flex items-center gap-2 px-2 py-[5px] text-left text-[11.5px] font-medium text-slate-700 hover:bg-[#FCE7ED] hover:text-[#881337] rounded-[5px] transition-colors cursor-grab active:cursor-grabbing"
                    >
                      <CatalogIcon iconKey={item.iconKey} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
