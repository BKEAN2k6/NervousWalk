import {
  Activity,
  BarChart3,
  Camera,
  CheckCircle2,
  GitBranch,
  ShieldAlert,
} from 'lucide-react';
import type { TabId } from '../types';

interface StripMenuProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  activeFaultsCount: number;
  alertCount: number;
}

const ITEMS: Array<{
  id: TabId;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'live', label: 'Live Experiment', icon: Camera },
  { id: 'sensors', label: 'Sensor Monitor', icon: Activity },
  { id: 'alerts', label: 'Safety / Alerts', icon: ShieldAlert },
  { id: 'results', label: 'Experiment Results', icon: BarChart3 },
  { id: 'status', label: 'System Status', icon: CheckCircle2 },
  { id: 'architecture', label: 'Architecture', icon: GitBranch },
];

export function StripMenu({
  activeTab,
  onSelectTab,
  activeFaultsCount,
  alertCount,
}: StripMenuProps) {
  return (
    <div className="border-t border-slate-800/70 bg-slate-950/70">
      <nav
        aria-label="NervousWalk Navigation Strip"
        className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6"
      >
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                active
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100 shadow-sm shadow-cyan-950/50'
                  : 'border-transparent bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:bg-slate-900 hover:text-slate-100'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-cyan-300' : 'text-slate-500'}`} />
              <span>{item.label}</span>
              {item.id === 'alerts' && alertCount > 0 && (
                <span className="rounded-full bg-slate-800 px-1.5 py-0.2 font-mono text-[10px] text-slate-300">
                  {alertCount}
                </span>
              )}
              {item.id === 'status' && activeFaultsCount > 0 && (
                <span className="h-2 w-2 rounded-full bg-amber-400" title={`${activeFaultsCount} active fault(s)`} />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
