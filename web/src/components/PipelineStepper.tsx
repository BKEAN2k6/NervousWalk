import { AlertCircle, CheckCircle2, ChevronRight } from 'lucide-react';
import type { CameraStatus, FusionStatus, ImuStatus, TabId } from '../types';

interface PipelineStepperProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  cameraStatus: CameraStatus;
  imuStatus: ImuStatus;
  calibrated: boolean;
  fusionStatus: FusionStatus;
}

export function PipelineStepper({
  activeTab,
  onSelectTab,
  cameraStatus,
  imuStatus,
  calibrated,
  fusionStatus,
}: PipelineStepperProps) {
  const inputOk = cameraStatus === 'ok' && imuStatus === 'ok' && calibrated;
  const aiOk = cameraStatus === 'ok';
  const fusionOk = fusionStatus === 'valid';

  const steps: Array<{
    num: string;
    title: string;
    subtitle: string;
    target: TabId;
    healthy: boolean;
    active: boolean;
  }> = [
    {
      num: 'BƯỚC 01',
      title: 'RGB + IMU Input',
      subtitle: 'ESP32 · MPU6050 · Camera',
      target: 'sensors',
      healthy: inputOk,
      active: activeTab === 'sensors',
    },
    {
      num: 'BƯỚC 02',
      title: 'AI 4 Lớp Địa Hình',
      subtitle: 'normal · uneven · pothole · step',
      target: 'live',
      healthy: aiOk,
      active: activeTab === 'live',
    },
    {
      num: 'BƯỚC 03',
      title: 'Bù Hình Học (A vs B)',
      subtitle: 'Ground-plane + pitch_rad',
      target: 'architecture',
      healthy: fusionOk,
      active: activeTab === 'architecture',
    },
    {
      num: 'BƯỚC 04',
      title: 'Safety Gate & Audio',
      subtitle: 'Fail-safe · Local cue',
      target: 'alerts',
      healthy: fusionOk,
      active: activeTab === 'alerts',
    },
    {
      num: 'BƯỚC 05',
      title: 'Ma Trận MAE/RMSE',
      subtitle: '5 góc × 3 cự ly (CSV)',
      target: 'results',
      healthy: true,
      active: activeTab === 'results',
    },
  ];

  return (
    <div className="glass-panel rounded-2xl border border-slate-800/90 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Luồng xử lý AIoT NervousWalk V1 (5-Step Pipeline)
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          ms · m/s² · rad/s · m (góc ° chỉ ở UI)
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {steps.map((step, idx) => (
          <button
            key={step.num}
            onClick={() => onSelectTab(step.target)}
            className={`group relative flex items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
              step.active
                ? 'border-cyan-400/60 bg-cyan-500/15 shadow-sm shadow-cyan-950/60'
                : !step.healthy
                  ? 'border-amber-500/40 bg-amber-950/20 hover:border-amber-400/60'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
            }`}
          >
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-mono text-[10px] font-semibold ${
                    step.active ? 'text-cyan-300' : !step.healthy ? 'text-amber-300' : 'text-slate-500'
                  }`}
                >
                  {step.num}
                </span>
                {step.healthy ? (
                  <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                ) : (
                  <AlertCircle className="h-3 w-3 text-amber-400" />
                )}
              </div>
              <div className="mt-0.5 truncate text-xs font-semibold text-slate-100">{step.title}</div>
              <div className="truncate text-[10px] text-slate-400">{step.subtitle}</div>
            </div>
            {idx < steps.length - 1 && (
              <ChevronRight className="hidden h-4 w-4 shrink-0 text-slate-600 transition group-hover:text-cyan-400 xl:block" />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
