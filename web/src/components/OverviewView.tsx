import {
  Activity,
  ArrowRight,
  BarChart3,
  Camera,
  CheckCircle2,
  Cpu,
  GitBranch,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import type { TabId } from '../types';
import { NervousWalkLogo } from './NervousWalkLogo';

interface OverviewViewProps {
  onSelectTab: (tab: TabId) => void;
  wsConnected: boolean;
}

const FLOW_CARDS: Array<{
  step: string;
  route: string;
  title: string;
  desc: string;
  target: TabId;
  icon: typeof Activity;
}> = [
  {
    step: 'Bước 01',
    route: '/sensors',
    title: 'Thu thập Cảm biến RGB + IMU',
    desc: 'Camera RGB kết hợp ESP32 + MPU6050 truyền dữ liệu gia tốc (m/s²), vận tốc góc (rad/s) và góc nghiêng (rad) kèm timestamp ms.',
    target: 'sensors',
    icon: Activity,
  },
  {
    step: 'Bước 02',
    route: '/live-ai',
    title: 'Nhận diện AI 4 Lớp Địa Hình',
    desc: 'Mô hình YOLO11n V2 & bản nén Edge 416 INT8 ONNX (~2.95 MB) nhận diện 4 lớp mặt đất: normal, uneven_surface, pothole, step.',
    target: 'live',
    icon: Camera,
  },
  {
    step: 'Bước 03',
    route: '/architecture',
    title: 'Bù Hình Học Mặt Phẳng Đất (A vs B)',
    desc: 'So sánh trực tiếp Baseline A (góc cố định) và Method B (bù góc nghiêng pitch_rad từ IMU) với 4 JSON Schema chuẩn hóa.',
    target: 'architecture',
    icon: GitBranch,
  },
  {
    step: 'Bước 04',
    route: '/alerts',
    title: 'Cổng An Toàn Fail-Safe & Âm Thanh',
    desc: 'Khi mất/che camera, ngắt IMU hoặc thiếu hiệu chuẩn, hệ thống phát unavailable/uncertain — tuyệt đối không báo "Đường an toàn".',
    target: 'alerts',
    icon: ShieldAlert,
  },
  {
    step: 'Bước 05',
    route: '/results',
    title: 'Đánh Giá Định Lượng MAE / RMSE',
    desc: 'Ma trận thực nghiệm 5 góc nghiêng (-20°..+20°) × 3 cự ly (0.5m..1.5m), hỗ trợ nạp CSV đo thật để tính MAE/RMSE minh bạch.',
    target: 'results',
    icon: BarChart3,
  },
];

export function OverviewView({ onSelectTab, wsConnected }: OverviewViewProps) {
  return (
    <div className="space-y-10 pb-6">
      {/* 1. HERO SECTION */}
      <section className="glass-panel rounded-3xl border border-slate-800/90 p-6 sm:p-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 font-mono text-xs font-semibold text-cyan-200">
              <Sparkles className="h-3.5 w-3.5" />
              HỆ THỐNG AIoT HỖ TRỢ DI CHUYỂN · NERVOUSWALK V1
            </div>

            <div className="flex items-center gap-4">
              <NervousWalkLogo className="h-14 w-14 shrink-0 shadow-lg shadow-cyan-950/60" />
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  NervousWalk V1
                </h1>
                <p className="mt-1 text-base font-medium text-emerald-300">
                  Bước đi vững hơn nhờ AI thị giác và bù góc nghiêng IMU.
                </p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              Gậy hỗ trợ di chuyển thông minh ứng dụng <strong className="text-white">YOLO11n Edge ONNX</strong> kết hợp cảm biến quán tính <strong className="text-white">ESP32 + MPU6050</strong> giúp phát hiện sớm 4 lớp nguy cơ mặt đất và hiệu chỉnh sai số khoảng cách khi gậy bị nghiêng trong quá trình di chuyển tại Việt Nam.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={() => onSelectTab('live')}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-950/50 transition hover:bg-cyan-300"
              >
                Thử Demo Live AI ngay
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => onSelectTab('architecture')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-cyan-500/50 hover:bg-slate-800"
              >
                Khám Phá Kiến Trúc AIoT
                <ArrowRight className="h-4 w-4 text-cyan-300" />
              </button>
            </div>
          </div>

          {/* Right visual summary card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-5 space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-cyan-300">MỤC TIÊU KHOA HỌC V1</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                    wsConnected
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-200'
                  }`}
                >
                  {wsConnected ? 'Backend Live' : 'Demo Mode'}
                </span>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3">
                  <div className="font-semibold text-rose-200">Baseline A — Camera Only (Góc cố định)</div>
                  <p className="mt-1 text-slate-300">
                    Khi người dùng nghiêng gậy (±10°, ±20°), tia chiếu hình học bị lệch khiến khoảng cách ước lượng sai số lớn.
                  </p>
                </div>
                <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/25 p-3">
                  <div className="font-semibold text-cyan-200">Method B — Camera + IMU Geometric Compensation</div>
                  <p className="mt-1 text-slate-300">
                    Đọc góc nghiêng <code className="text-cyan-300">pitch_rad</code> từ MPU6050 để bù hình chiếu mặt phẳng đất có điều kiện theo thời gian thực.
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] text-amber-200">
                Nguyên tắc an toàn: Khi lỗi cảm biến hoặc thiếu hiệu chuẩn → xuất <code className="font-mono font-semibold">unavailable / uncertain</code>, không bao giờ báo "Đường an toàn".
              </div>
            </div>
          </div>
        </div>

        {/* Verified Technical Snapshot Strip */}
        <div className="mt-8 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-6 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">MÔ HÌNH AI V1</div>
            <div className="mt-1 text-sm font-bold text-white">YOLO11n Edge 416 INT8</div>
            <div className="mt-0.5 text-xs text-slate-400">~2.95 MB ONNX · Chạy CPU không cần GPU</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">4 LỚP ĐỊA HÌNH</div>
            <div className="mt-1 text-sm font-bold text-white">normal · uneven · pothole · step</div>
            <div className="mt-0.5 text-xs text-slate-400">Tập trung nguy cơ bề mặt cự ly gần</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">MA TRẬN KIỂM CHỨNG</div>
            <div className="mt-1 text-sm font-bold text-white">5 Góc × 3 Cự ly (MAE/RMSE)</div>
            <div className="mt-0.5 text-xs text-slate-400">-20°..+20° × 0.5m / 1.0m / 1.5m</div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">CHUẨN GIAO TIẾP</div>
            <div className="mt-1 text-sm font-bold text-white">4 JSON Contracts + WebSocket</div>
            <div className="mt-0.5 text-xs text-slate-400">ms · m/s² · rad/s · m · FastAPI + React</div>
          </div>
        </div>
      </section>

      {/* 2. 5-STEP UNIFIED FLOW */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-white">Hành Trình 5 Bước Khép Kín (5-Step AIoT Flow)</h2>
          <p className="mt-1 text-sm text-slate-400">
            Bấm trực tiếp vào bất kỳ bước nào để mở màn hình vận hành tương ứng trong Dashboard.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FLOW_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.step}
                onClick={() => onSelectTab(card.target)}
                className="glass-panel group flex flex-col justify-between rounded-2xl border border-slate-800/90 p-5 text-left transition hover:border-cyan-500/50 hover:bg-slate-900/90"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-300">
                      {card.step}
                    </span>
                    <span className="font-mono text-xs text-slate-500">{card.route}</span>
                  </div>
                  <div className="flex items-center gap-2 text-base font-bold text-white group-hover:text-cyan-200">
                    <Icon className="h-4 w-4 shrink-0 text-cyan-400" />
                    <span>{card.title}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">{card.desc}</p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-cyan-300">
                  Mở màn hình này
                  <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. TARGET USERS & V1->V2 ROADMAP */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="glass-panel rounded-2xl border border-slate-800/90 p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-cyan-300">
            <Users className="h-4 w-4" />
            Đối tượng hưởng lợi
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Người cao tuổi, người suy giảm thị lực hoặc gặp khó khăn về di chuyển tại đô thị Việt Nam — nơi vỉa hè thường có ổ gà, bậc thềm và bề mặt gồ ghề ở cự ly gần.
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-800/90 p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
            <Cpu className="h-4 w-4" />
            Đội ngũ 4 vai trò (V1 Monorepo)
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Phân tách độc lập: <strong>Full-stack & Integration</strong> (Backend/Web), <strong>AI/CV</strong> (YOLO11n ONNX), <strong>Embedded/IoT</strong> (ESP32 + MPU6050), và <strong>Sensor Fusion / Validation</strong> (MAE/RMSE).
          </p>
        </div>

        <div className="glass-panel rounded-2xl border border-slate-800/90 p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
            <CheckCircle2 className="h-4 w-4" />
            Định hướng mở rộng V2
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Hoàn tất bộ đo MAE/RMSE thực tế với phần cứng gậy thật, sau đó mở rộng nhận diện vật cản tĩnh/động (người đi bộ, ghế đá, mép vỉa hè) và chạy trực tiếp trên thiết bị biên.
          </p>
        </div>
      </section>
    </div>
  );
}
