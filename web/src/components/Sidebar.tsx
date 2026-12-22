import {
  Activity,
  AlertTriangle,
  BarChart3,
  Camera,
  CheckCircle2,
  GitBranch,
  ShieldAlert,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { SafetyState, TabId } from '../types';

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  wsConnected: boolean;
  safetyState: SafetyState;
  activeFaultsCount: number;
  alertCount: number;
  imuRateHz: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavGroup {
  heading: string;
  items: Array<{
    id: TabId;
    label: string;
    badge: string;
    icon: typeof Activity;
  }>;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  wsConnected,
  safetyState,
  activeFaultsCount,
  alertCount,
  imuRateHz,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const groups: NavGroup[] = [
    {
      heading: 'VẬN HÀNH & THỰC NGHIỆM',
      items: [
        { id: 'live', label: 'Live Experiment', badge: '4 Classes', icon: Camera },
        { id: 'sensors', label: 'Sensor Monitor', badge: `${imuRateHz.toFixed(0)} Hz`, icon: Activity },
        { id: 'alerts', label: 'Safety / Alert Stream', badge: `${alertCount}`, icon: ShieldAlert },
      ],
    },
    {
      heading: 'ĐÁNH GIÁ & HỆ THỐNG',
      items: [
        { id: 'results', label: 'Experiment Results', badge: '5×3 Matrix', icon: BarChart3 },
        {
          id: 'status',
          label: 'System Status',
          badge: activeFaultsCount > 0 ? `${activeFaultsCount} Fault` : 'V1 Scope',
          icon: CheckCircle2,
        },
      ],
    },
    {
      heading: 'KIẾN TRÚC & ĐẶC TẢ',
      items: [{ id: 'architecture', label: 'Architecture & Contracts', badge: '4 Schemas', icon: GitBranch }],
    },
  ];

  const handleSelect = (id: TabId) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const content = (
    <aside className="flex h-full w-64 flex-col border-r border-slate-800/90 bg-slate-950/95">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-300 shadow-sm shadow-cyan-950">
            <Activity className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold tracking-tight text-white">NervousWalk</span>
              <span className="rounded-md border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                V1
              </span>
            </div>
            <p className="text-[11px] text-slate-400">AI + IMU Mobility Cane</p>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-900 hover:text-slate-200 lg:hidden"
          aria-label="Đóng menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {groups.map((group) => (
          <div key={group.heading}>
            <div className="mb-2 px-2 text-[10px] font-semibold tracking-wider text-slate-500">
              {group.heading}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelect(item.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium transition ${
                      active
                        ? 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-100 shadow-sm shadow-cyan-950/60'
                        : 'border border-transparent text-slate-400 hover:bg-slate-900/90 hover:text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`ml-2 shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'bg-slate-900 text-slate-400 ring-1 ring-slate-800'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Live Snapshot */}
      <div className="border-t border-slate-800/80 p-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
              {wsConnected ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-amber-400" />
              )}
              {wsConnected ? 'FastAPI WS Live' : 'Local Mock Mode'}
            </span>
            <span
              className={`h-2 w-2 rounded-full ${
                wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Safety Gate</span>
            <span className="font-mono uppercase text-slate-200">{safetyState}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-950/30 px-2 py-1 text-[10px] font-medium text-amber-200">
            <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
            <span>DEMO / MOCK / PLACEHOLDER</span>
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block">{content}</div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
