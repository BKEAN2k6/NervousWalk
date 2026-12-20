import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Camera,
  Code2,
  Cpu,
  GitCompare,
  Monitor,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import type { TelemetryBundle } from '../types';

interface LayerNode {
  id: string;
  stage: string;
  title: string;
  owner: string;
  contract: string;
  units: string;
  failureBehavior: string;
  details: string[];
  accent: string;
  icon: typeof Camera;
}

const NODES: LayerNode[] = [
  {
    id: 'rgb',
    stage: '01 · INPUT',
    title: 'RGB Camera / Video',
    owner: 'AI/CV',
    contract: 'ai_detection.schema.json',
    units: 'timestamp_ms (ms), bbox_norm (0–1)',
    failureBehavior: 'Camera bị che hoặc ngắt → camera_status: occluded / disconnected → Fusion trả unavailable.',
    details: [
      'Đầu vào RGB camera/video trên gậy hoặc replay offline',
      'Không lưu video chứa danh tính (khuôn mặt / biển số)',
    ],
    accent: 'border-sky-500/50 bg-sky-500/10 text-sky-300',
    icon: Camera,
  },
  {
    id: 'imu',
    stage: '01 · INPUT',
    title: 'ESP32 + MPU6050 IMU',
    owner: 'Embedded/IoT',
    contract: 'iot_imu.schema.json',
    units: 'accel (m/s²), gyro (rad/s), pitch/roll (rad)',
    failureBehavior: 'Ngắt kết nối hoặc thiếu hiệu chuẩn → imu_status != ok / calibrated=false → Fusion trả uncertain.',
    details: [
      'Streaming gia tốc & vận tốc góc kèm timestamp_ms',
      'Góc hiển thị độ (°) chỉ ở tầng UI',
    ],
    accent: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
    icon: Activity,
  },
  {
    id: 'ai',
    stage: '02 · PERCEPTION',
    title: 'Laptop AI Inference',
    owner: 'AI/CV',
    contract: 'ai_detection.schema.json',
    units: 'latency (ms), confidence (0–1)',
    failureBehavior: 'Khi chưa nạp model thật, confidence = 0.0 và đánh dấu is_mock = true.',
    details: [
      '4 lớp địa hình V1: normal, uneven_surface, pothole, step',
      'Chạy cục bộ trên laptop, không đẩy dữ liệu bệnh nhân lên cloud',
    ],
    accent: 'border-indigo-500/50 bg-indigo-500/10 text-indigo-300',
    icon: Cpu,
  },
  {
    id: 'fusion',
    stage: '03 · FUSION',
    title: 'Ground-Plane Geometry',
    owner: 'Sensor Fusion / Validation',
    contract: 'fusion_estimate.schema.json',
    units: 'distance_m (m), sync_delta_ms (ms)',
    failureBehavior: 'Thiếu đồng bộ, góc không hợp lệ, hoặc lỗi cảm biến → unavailable / uncertain.',
    details: [
      'Baseline A: Camera Only (góc nghiêng cố định)',
      'Method B: Camera + IMU bù góc nghiêng pitch_rad',
      'Đánh giá MAE/RMSE trên ma trận 5 góc × 3 cự ly',
    ],
    accent: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
    icon: GitCompare,
  },
  {
    id: 'gate',
    stage: '04 · SAFETY GATE',
    title: 'Safety State & Alert Engine',
    owner: 'Leader (Integration)',
    contract: 'alert_event.schema.json',
    units: 'distance_m (m), severity enum',
    failureBehavior: 'TUYỆT ĐỐI KHÔNG xuất "Safe path / Đường an toàn" ở bất kỳ trạng thái nào.',
    details: [
      'Trạng thái hợp lệ: caution, warning, uncertain, unavailable',
      'Điều khiển audio_cue cục bộ: none, double_beep, rapid_beep, fault_tone',
    ],
    accent: 'border-rose-500/50 bg-rose-500/10 text-rose-300',
    icon: ShieldAlert,
  },
  {
    id: 'audio',
    stage: '05 · OUTPUT',
    title: 'Local Audio Warning',
    owner: 'Leader / Embedded',
    contract: 'alert_event.schema.json',
    units: 'Web Audio API / buzzer cue',
    failureBehavior: 'Khi lỗi cảm biến, phát fault_tone để báo mất tin cậy.',
    details: [
      'Cảnh báo âm thanh cục bộ không phụ thuộc Internet',
      'Ưu tiên phản hồi nhanh cho pothole/step cự ly gần',
    ],
    accent: 'border-violet-500/50 bg-violet-500/10 text-violet-300',
    icon: Volume2,
  },
  {
    id: 'dashboard',
    stage: '05 · OUTPUT',
    title: 'FastAPI WS + 5-Screen UI',
    owner: 'Leader (Full-stack)',
    contract: '4 shared JSON schemas',
    units: 'WebSocket /ws/telemetry (500ms tick)',
    failureBehavior: 'Khi Backend offline, UI gắn nhãn rõ Local Mock / Placeholder.',
    details: [
      '5 màn hình: Live Experiment, Sensor Monitor, Safety/Alert, Results, System Status',
      'Không xây 3D Digital Twin, GPS, SOS hay mobile app trong V1',
    ],
    accent: 'border-cyan-500/50 bg-cyan-500/10 text-cyan-300',
    icon: Monitor,
  },
];

interface ArchitectureViewProps {
  bundle?: TelemetryBundle;
}

export function ArchitectureView({ bundle }: ArchitectureViewProps) {
  const [selectedId, setSelectedId] = useState<string>('fusion');
  const [contractTab, setContractTab] = useState<'ai' | 'iot' | 'fusion' | 'alert'>('fusion');
  const selected = NODES.find((n) => n.id === selectedId) ?? NODES[0];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Kiến trúc AIoT NervousWalk V1 (Dataflow Pipeline)
            </h2>
            <p className="text-sm text-slate-400">
              Tham khảo phong cách trình bày luồng kiến trúc trực quan — tuân thủ tuyệt đối phạm vi V1 (không 3D Digital Twin, không GPS/SOS).
            </p>
          </div>
          <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
            Click từng khối để xem JSON Contract & Quy tắc lỗi
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-5 md:items-center">
          <div className="space-y-3">
            {NODES.slice(0, 2).map((node) => {
              const Icon = node.icon;
              return (
                <button
                  key={node.id}
                  onClick={() => setSelectedId(node.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selectedId === node.id
                      ? 'border-sky-400 bg-slate-800 shadow-lg shadow-sky-950/50'
                      : 'border-slate-700/80 bg-slate-950/60 hover:border-slate-600'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                    <span>{node.stage}</span>
                    <Icon className="h-3.5 w-3.5 text-slate-300" />
                  </div>
                  <div className="text-sm font-semibold text-slate-100">{node.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{node.owner}</div>
                </button>
              );
            })}
          </div>

          <div className="hidden justify-center md:flex">
            <ArrowRight className="h-5 w-5 text-slate-500" />
          </div>

          <div className="space-y-3">
            {NODES.slice(2, 4).map((node) => {
              const Icon = node.icon;
              return (
                <button
                  key={node.id}
                  onClick={() => setSelectedId(node.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selectedId === node.id
                      ? 'border-sky-400 bg-slate-800 shadow-lg shadow-sky-950/50'
                      : 'border-slate-700/80 bg-slate-950/60 hover:border-slate-600'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                    <span>{node.stage}</span>
                    <Icon className="h-3.5 w-3.5 text-slate-300" />
                  </div>
                  <div className="text-sm font-semibold text-slate-100">{node.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{node.owner}</div>
                </button>
              );
            })}
          </div>

          <div className="hidden justify-center md:flex">
            <ArrowRight className="h-5 w-5 text-slate-500" />
          </div>

          <div className="space-y-3">
            {NODES.slice(4).map((node) => {
              const Icon = node.icon;
              return (
                <button
                  key={node.id}
                  onClick={() => setSelectedId(node.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    selectedId === node.id
                      ? 'border-sky-400 bg-slate-800 shadow-lg shadow-sky-950/50'
                      : 'border-slate-700/80 bg-slate-950/60 hover:border-slate-600'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                    <span>{node.stage}</span>
                    <Icon className="h-3.5 w-3.5 text-slate-300" />
                  </div>
                  <div className="text-sm font-semibold text-slate-100">{node.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{node.owner}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold ${selected.accent}`}>
              {selected.stage}
            </span>
            <h3 className="text-lg font-semibold text-white">{selected.title}</h3>
          </div>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-xs text-slate-400">Phụ trách (Team Role)</dt>
              <dd className="mt-1 font-medium text-slate-100">{selected.owner}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <dt className="text-xs text-slate-400">JSON Contract</dt>
              <dd className="mt-1 font-mono text-xs text-sky-300">shared/schemas/{selected.contract}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:col-span-2">
              <dt className="text-xs text-slate-400">Quy ước đơn vị</dt>
              <dd className="mt-1 font-mono text-xs text-slate-200">{selected.units}</dd>
            </div>
          </dl>
          <ul className="mt-4 space-y-1.5 text-sm text-slate-300">
            {selected.details.map((d) => (
              <li key={d} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-5">
          <div className="mb-2 flex items-center gap-2 text-amber-300">
            <AlertTriangle className="h-4 w-4" />
            <h4 className="text-sm font-semibold">Fail-Safe Behavior</h4>
          </div>
          <p className="text-sm leading-relaxed text-amber-100/90">{selected.failureBehavior}</p>
        </div>
      </div>

      {bundle && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Code2 className="h-4 w-4 text-sky-400" />
              <span>Live JSON Contract Inspector (4 Contracts)</span>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(['ai', 'iot', 'fusion', 'alert'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setContractTab(k)}
                  className={`rounded-lg border px-2.5 py-1 font-mono ${
                    contractTab === k
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
          <pre className="max-h-72 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-300">
            {JSON.stringify(bundle[contractTab], null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
