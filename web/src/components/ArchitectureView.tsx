import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Code2,
  Cpu,
  GitCompare,
  Layers,
  Monitor,
  ShieldAlert,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { TelemetryBundle } from '../types';
import { NervousWalkLogo } from './NervousWalkLogo';

interface LayerNode {
  id: string;
  stage: string;
  title: string;
  owner: string;
  contract: 'ai' | 'iot' | 'fusion' | 'alert';
  schemaFile: string;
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
    owner: 'AI/CV Role',
    contract: 'ai',
    schemaFile: 'shared/schemas/ai_detection.schema.json',
    units: 'timestamp_ms (ms), bbox_norm (0–1)',
    failureBehavior: 'Camera bị che hoặc ngắt → camera_status: occluded / disconnected → Fusion phát unavailable.',
    details: [
      'Đầu vào RGB camera/video trên gậy hoặc replay offline',
      'Không lưu video chứa danh tính (khuôn mặt / biển số)',
    ],
    accent: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
    icon: Camera,
  },
  {
    id: 'imu',
    stage: '01 · INPUT',
    title: 'ESP32 + MPU6050 IMU',
    owner: 'Embedded/IoT Role',
    contract: 'iot',
    schemaFile: 'shared/schemas/iot_imu.schema.json',
    units: 'accel (m/s²), gyro (rad/s), pitch/roll (rad)',
    failureBehavior: 'Ngắt kết nối hoặc thiếu hiệu chuẩn → imu_status != ok / calibrated=false → Fusion phát uncertain.',
    details: [
      'Streaming gia tốc & vận tốc góc kèm timestamp_ms',
      'Góc nghiêng lưu bằng rad, chỉ đổi sang độ (°) ở tầng UI',
    ],
    accent: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    icon: Activity,
  },
  {
    id: 'ai',
    stage: '02 · PERCEPTION',
    title: 'Laptop AI Inference',
    owner: 'AI/CV Role',
    contract: 'ai',
    schemaFile: 'shared/schemas/ai_detection.schema.json',
    units: 'inference_latency_ms (ms), confidence (0–1)',
    failureBehavior: 'Khi chạy mô phỏng/chưa nạp trọng số thật: confidence = 0.0 và is_mock = true.',
    details: [
      'Phân loại đúng 4 lớp địa hình V1: normal, uneven_surface, pothole, step',
      'Chạy cục bộ trên laptop, không gửi dữ liệu sức khỏe cá nhân lên cloud',
    ],
    accent: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-300',
    icon: Cpu,
  },
  {
    id: 'fusion',
    stage: '03 · FUSION',
    title: 'Ground-Plane Geometry',
    owner: 'Sensor Fusion / Validation',
    contract: 'fusion',
    schemaFile: 'shared/schemas/fusion_estimate.schema.json',
    units: 'distance_m (m), tilt_pitch_rad (rad), sync_delta_ms (ms)',
    failureBehavior: 'Thiếu đồng bộ, góc không hợp lệ, hoặc lỗi cảm biến → unavailable / uncertain.',
    details: [
      'Baseline A: Camera Only (giả định góc nghiêng cố định)',
      'Method B: Camera + IMU bù hình học theo pitch_rad',
      'Đánh giá MAE/RMSE trên ma trận 5 góc (-20°..+20°) × 3 cự ly (0.5m..1.5m)',
    ],
    accent: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    icon: GitCompare,
  },
  {
    id: 'gate',
    stage: '04 · SAFETY GATE',
    title: 'Safety State & Alert Engine',
    owner: 'Leader (Integration)',
    contract: 'alert',
    schemaFile: 'shared/schemas/alert_event.schema.json',
    units: 'distance_m (m), severity & audio_cue enums',
    failureBehavior: 'TUYỆT ĐỐI KHÔNG xuất "Safe path / Đường an toàn" ở bất kỳ trạng thái nào.',
    details: [
      'Trạng thái hợp lệ duy nhất: caution, warning, uncertain, unavailable',
      'Điều phối cảnh báo âm thanh cục bộ (none, double_beep, rapid_beep, fault_tone)',
    ],
    accent: 'border-rose-500/40 bg-rose-500/10 text-rose-300',
    icon: ShieldAlert,
  },
  {
    id: 'audio',
    stage: '05 · OUTPUT',
    title: 'Local Audio Warning',
    owner: 'Leader / Embedded',
    contract: 'alert',
    schemaFile: 'shared/schemas/alert_event.schema.json',
    units: 'Web Audio API / local buzzer cue',
    failureBehavior: 'Khi lỗi cảm biến hoặc thiếu calibration, phát fault_tone báo mất tin cậy.',
    details: [
      'Phản hồi âm thanh cục bộ không phụ thuộc kết nối Internet',
      'Ưu tiên cảnh báo nhanh cho pothole/step cự ly ≤ 1.0 m',
    ],
    accent: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
    icon: Volume2,
  },
  {
    id: 'dashboard',
    stage: '05 · OUTPUT',
    title: 'FastAPI WS + 5-Screen UI',
    owner: 'Leader (Full-stack)',
    contract: 'fusion',
    schemaFile: '4 shared JSON schemas',
    units: 'WebSocket /ws/telemetry (500ms tick)',
    failureBehavior: 'Khi Backend offline, UI gắn nhãn rõ DEMO / MOCK / PLACEHOLDER.',
    details: [
      '5 màn hình V1: Live Experiment, Sensor Monitor, Safety/Alert, Results, System Status',
      'Không xây 3D Digital Twin, GPS, SOS, mobile app hay EHR trong V1',
    ],
    accent: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
    icon: Monitor,
  },
];

const SCHEMA_META: Record<
  'ai' | 'iot' | 'fusion' | 'alert',
  { file: string; required: string[]; units: string }
> = {
  ai: {
    file: 'shared/schemas/ai_detection.schema.json',
    required: ['schema_version', 'timestamp_ms', 'frame_id', 'camera_status', 'data_source', 'is_mock', 'detections'],
    units: 'timestamp_ms (ms), bbox_norm (0..1)',
  },
  iot: {
    file: 'shared/schemas/iot_imu.schema.json',
    required: ['schema_version', 'timestamp_ms', 'device_id', 'imu_status', 'calibrated', 'accel_mps2', 'gyro_radps', 'pitch_rad', 'roll_rad'],
    units: 'accel (m/s²), gyro (rad/s), pitch/roll (rad)',
  },
  fusion: {
    file: 'shared/schemas/fusion_estimate.schema.json',
    required: ['schema_version', 'timestamp_ms', 'fusion_status', 'safety_state', 'terrain_class', 'baseline_a_distance_m', 'method_b_distance_m', 'reason_code'],
    units: 'distance_m (m), tilt_pitch_rad (rad), sync_delta_ms (ms)',
  },
  alert: {
    file: 'shared/schemas/alert_event.schema.json',
    required: ['schema_version', 'event_id', 'timestamp_ms', 'severity', 'safety_state', 'terrain_class', 'distance_m', 'audio_cue', 'message'],
    units: 'timestamp_ms (ms), distance_m (m)',
  },
};

interface ArchitectureViewProps {
  bundle?: TelemetryBundle;
}

export function ArchitectureView({ bundle }: ArchitectureViewProps) {
  const [selectedId, setSelectedId] = useState<string>('fusion');
  const [contractTab, setContractTab] = useState<'ai' | 'iot' | 'fusion' | 'alert'>('fusion');
  const selected = NODES.find((n) => n.id === selectedId) ?? NODES[0];
  const activeSchema = SCHEMA_META[contractTab];

  const handleSelectNode = (node: LayerNode) => {
    setSelectedId(node.id);
    setContractTab(node.contract);
  };

  return (
    <div className="space-y-6">
      {/* Hero Architecture Banner */}
      <div className="glass-panel rounded-2xl border border-slate-800/90 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <NervousWalkLogo className="h-11 w-11 shrink-0 shadow-md shadow-cyan-950/60" />
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 font-mono text-xs font-semibold text-cyan-200">
                <Layers className="h-3.5 w-3.5" />
                KIẾN TRÚC AIoT · NERVOUSWALK V1 (4 JSON CONTRACTS)
              </div>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-white">
              Luồng Dữ Liệu Cảm Biến → AI → Bù Hình Học IMU → Cảnh Báo An Toàn
            </h2>
            <p className="text-sm leading-relaxed text-slate-400">
              Kiến trúc module hóa cho đội 4 thành viên (Full-stack/Integration, AI/CV, Embedded/IoT, Sensor Fusion) với mục tiêu khoa học kiểm chứng sai số <span className="font-mono text-slate-200">MAE / RMSE</span> giữa <strong className="text-slate-200">Baseline A</strong> và <strong className="text-cyan-300">Method B</strong>.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="text-[10px] text-slate-500">TERRAIN CLASSES</div>
              <div className="mt-0.5 font-mono font-semibold text-white">4 lớp V1</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="text-[10px] text-slate-500">VALIDATION MATRIX</div>
              <div className="mt-0.5 font-mono font-semibold text-cyan-300">5 góc × 3 cự ly</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="text-[10px] text-slate-500">CONTRACTS</div>
              <div className="mt-0.5 font-mono font-semibold text-emerald-300">4 JSON Schemas</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2">
              <div className="text-[10px] text-slate-500">FAIL-SAFE</div>
              <div className="mt-0.5 font-mono font-semibold text-amber-300">No "Safe Path"</div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Layered Diagram */}
      <div className="glass-panel rounded-2xl border border-slate-800/90 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">
            Sơ đồ luồng dữ liệu tương tác (Click từng khối để xem Contract & Fail-Safe)
          </h3>
          <span className="font-mono text-[11px] text-slate-400">
            Đồng bộ tự động với Live JSON Contract Inspector bên dưới
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-5 md:items-center">
          <div className="space-y-3">
            {NODES.slice(0, 2).map((node) => {
              const Icon = node.icon;
              return (
                <button
                  key={node.id}
                  onClick={() => handleSelectNode(node)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    selectedId === node.id
                      ? 'border-cyan-400 bg-slate-800/90 shadow-lg shadow-cyan-950/50'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                    <span>{node.stage}</span>
                    <Icon className="h-3.5 w-3.5 text-cyan-300" />
                  </div>
                  <div className="text-sm font-semibold text-slate-100">{node.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{node.owner}</div>
                </button>
              );
            })}
          </div>

          <div className="hidden justify-center md:flex">
            <ArrowRight className="h-5 w-5 text-cyan-500/60" />
          </div>

          <div className="space-y-3">
            {NODES.slice(2, 4).map((node) => {
              const Icon = node.icon;
              return (
                <button
                  key={node.id}
                  onClick={() => handleSelectNode(node)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    selectedId === node.id
                      ? 'border-cyan-400 bg-slate-800/90 shadow-lg shadow-cyan-950/50'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                    <span>{node.stage}</span>
                    <Icon className="h-3.5 w-3.5 text-cyan-300" />
                  </div>
                  <div className="text-sm font-semibold text-slate-100">{node.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{node.owner}</div>
                </button>
              );
            })}
          </div>

          <div className="hidden justify-center md:flex">
            <ArrowRight className="h-5 w-5 text-cyan-500/60" />
          </div>

          <div className="space-y-3">
            {NODES.slice(4).map((node) => {
              const Icon = node.icon;
              return (
                <button
                  key={node.id}
                  onClick={() => handleSelectNode(node)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    selectedId === node.id
                      ? 'border-cyan-400 bg-slate-800/90 shadow-lg shadow-cyan-950/50'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400">
                    <span>{node.stage}</span>
                    <Icon className="h-3.5 w-3.5 text-cyan-300" />
                  </div>
                  <div className="text-sm font-semibold text-slate-100">{node.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{node.owner}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Layer Detail + Fail-Safe */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="glass-panel rounded-2xl border border-slate-800/90 p-5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-semibold ${selected.accent}`}>
              {selected.stage}
            </span>
            <h3 className="text-lg font-semibold text-white">{selected.title}</h3>
          </div>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <dt className="text-[11px] text-slate-400">Phụ trách (Team Role)</dt>
              <dd className="mt-1 font-medium text-slate-100">{selected.owner}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <dt className="text-[11px] text-slate-400">JSON Schema Contract</dt>
              <dd className="mt-1 font-mono text-xs text-cyan-300">{selected.schemaFile}</dd>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 sm:col-span-2">
              <dt className="text-[11px] text-slate-400">Quy ước đơn vị bắt buộc</dt>
              <dd className="mt-1 font-mono text-xs text-slate-200">{selected.units}</dd>
            </div>
          </dl>
          <ul className="mt-4 space-y-1.5 text-sm text-slate-300">
            {selected.details.map((d) => (
              <li key={d} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-amber-500/35 bg-amber-950/20 p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              <h4 className="text-sm font-semibold">Fail-Safe Behavior</h4>
            </div>
            <p className="text-sm leading-relaxed text-amber-100/90">{selected.failureBehavior}</p>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-slate-950/70 p-3 text-xs text-slate-300">
            <div className="font-semibold text-amber-200">Ràng buộc an toàn V1:</div>
            <p className="mt-1 text-slate-400">
              Mọi trạng thái lỗi cảm biến hoặc thiếu hiệu chuẩn phải xuất <code className="text-amber-300">unavailable / uncertain</code>, không bao giờ hiển thị "Đường an toàn".
            </p>
          </div>
        </div>
      </div>

      {/* Live JSON Contract Inspector for all 4 Schemas */}
      {bundle && (
        <div className="glass-panel rounded-2xl border border-slate-800/90 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Code2 className="h-4 w-4 text-cyan-400" />
                <span>Live JSON Contract Inspector (4 Schemas: AI · IoT · Fusion · Alert)</span>
              </div>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {activeSchema.file} · {activeSchema.units}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(['ai', 'iot', 'fusion', 'alert'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => setContractTab(k)}
                  className={`rounded-lg border px-3 py-1 font-mono uppercase transition ${
                    contractTab === k
                      ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-100'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs space-y-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Required Fields (v1.0)
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeSchema.required.map((f) => (
                    <span
                      key={f}
                      className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-cyan-300"
                    >
                      {f}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/25 p-2.5 text-[11px] text-amber-200">
                is_mock: <strong className="font-mono">{String(bundle[contractTab].is_mock)}</strong> · data_source:{' '}
                <strong className="font-mono">{bundle[contractTab].data_source}</strong>
              </div>
            </div>

            <pre className="max-h-80 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-slate-200 lg:col-span-2">
              {JSON.stringify(bundle[contractTab], null, 2)}
            </pre>
          </div>
        </div>
      )}

      {/* Strict V1 Scope Guardrails */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="glass-panel rounded-2xl border border-emerald-500/25 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            IN SCOPE — NERVOUSWALK V1
          </div>
          <ul className="space-y-1 text-xs text-slate-300">
            <li>• RGB camera/video + 4 lớp địa hình (`normal`, `uneven_surface`, `pothole`, `step`)</li>
            <li>• ESP32 + MPU6050 IMU streaming kèm timestamp chuẩn (`ms`, `m/s²`, `rad/s`)</li>
            <li>• Laptop AI inference + hiệu chỉnh hình học mặt phẳng đất có điều kiện</li>
            <li>• Cảnh báo âm thanh cục bộ + FastAPI WebSocket + Dashboard 5 màn hình</li>
          </ul>
        </div>
        <div className="glass-panel rounded-2xl border border-rose-500/25 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
            <XCircle className="h-4 w-4" />
            OUT OF SCOPE — TUYỆT ĐỐI KHÔNG XÂY Ở V1
          </div>
          <ul className="space-y-1 text-xs text-slate-400">
            <li>• Không 3D Digital Twin phòng/nhà, không chấm điểm an toàn (28→58)</li>
            <li>• Không GPS tracking, không SOS calling, không mobile app (iOS/Android)</li>
            <li>• Không tài khoản bệnh nhân/EHR, không exoskeleton/cân bằng robot</li>
            <li>• Không tuyên bố an toàn lâm sàng và không hard-code số liệu thực nghiệm giả</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
