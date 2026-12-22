import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Menu,
  Play,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Square,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { ArchitectureView } from './components/ArchitectureView';
import { ExperimentResultsView } from './components/ExperimentResultsView';
import { PipelineStepper } from './components/PipelineStepper';
import { Sidebar } from './components/Sidebar';
import { Sparkline } from './components/Sparkline';
import { buildLocalMockPacket, playAudioCue, radToDeg } from './lib/simulator';
import type {
  AIBackendMode,
  AIInferImageResponse,
  AIStatusResponse,
  AlertEventPacket,
  SafetyState,
  SimConfig,
  TabId,
  TelemetryBundle,
  TerrainClass,
} from './types';

const WS_URL = 'ws://localhost:8000/ws/telemetry';
const API_BASE = 'http://localhost:8000';

const TERRAIN_LABELS: Record<TerrainClass, string> = {
  normal: 'normal (Bình thường)',
  uneven_surface: 'uneven_surface (Gồ ghề)',
  pothole: 'pothole (Ổ gà / hố)',
  step: 'step (Bậc thềm)',
};

const SAFETY_STYLES: Record<SafetyState, { bg: string; label: string }> = {
  caution: {
    bg: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-100',
    label: 'CAUTION — Duy trì thận trọng (không tuyên bố đường an toàn)',
  },
  warning: {
    bg: 'border-rose-500/50 bg-rose-500/15 text-rose-100',
    label: 'WARNING — Phát hiện vật cản / địa hình nguy cơ phía trước',
  },
  uncertain: {
    bg: 'border-amber-500/50 bg-amber-500/15 text-amber-100',
    label: 'UNCERTAIN — Thiếu IMU hoặc chưa hiệu chuẩn (calibration)',
  },
  unavailable: {
    bg: 'border-slate-500/60 bg-slate-800/90 text-slate-100',
    label: 'UNAVAILABLE — Mất hoặc che khuất camera',
  },
};

const INITIAL_CFG: SimConfig = {
  running: true,
  terrainClass: 'pothole',
  tiltDeg: 10,
  targetDistanceM: 1.0,
  cameraStatus: 'ok',
  imuStatus: 'ok',
  calibrated: true,
  activeFaults: [],
};

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('live');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [cfg, setCfg] = useState<SimConfig>(INITIAL_CFG);
  const [wsConnected, setWsConnected] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [replayActive, setReplayActive] = useState(false);
  const [alertFilter, setAlertFilter] = useState<'all' | 'critical' | 'warning' | 'uncertain' | 'info'>('all');

  // Live AI & 1-click photo test state
  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [aiInputMode, setAiInputMode] = useState<'sim' | 'replay_samples' | 'custom'>('sim');
  const [aiBackend, setAiBackend] = useState<AIBackendMode>('auto');
  const [aiCustomSource, setAiCustomSource] = useState<string>('0');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [videoFeedFailed, setVideoFeedFailed] = useState(false);
  const [photoResult, setPhotoResult] = useState<AIInferImageResponse | null>(null);
  const [photoName, setPhotoName] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const frameRef = useRef(0);
  const eventRef = useRef(0);
  const replayIdxRef = useRef(0);
  const cfgRef = useRef(cfg);
  const lastCueRef = useRef<string>('');
  cfgRef.current = cfg;

  const [bundle, setBundle] = useState<TelemetryBundle>(() => buildLocalMockPacket(INITIAL_CFG, 1, 1));
  const [alerts, setAlerts] = useState<AlertEventPacket[]>([bundle.alert]);
  const [axHistory, setAxHistory] = useState<number[]>([]);
  const [azHistory, setAzHistory] = useState<number[]>([]);
  const [pitchHistory, setPitchHistory] = useState<number[]>([]);

  const ingestPacket = (packet: TelemetryBundle) => {
    setBundle(packet);
    setAlerts((prev) => [packet.alert, ...prev].slice(0, 60));
    setAxHistory((prev) => [...prev.slice(-29), packet.iot.accel_mps2.x]);
    setAzHistory((prev) => [...prev.slice(-29), packet.iot.accel_mps2.z]);
    setPitchHistory((prev) => [
      ...prev.slice(-29),
      packet.iot.pitch_rad !== null ? (packet.iot.pitch_rad * 180) / Math.PI : 0,
    ]);
    if (audioEnabled && packet.alert.audio_cue !== 'none') {
      const cueKey = `${packet.alert.safety_state}-${packet.alert.audio_cue}`;
      if (cueKey !== lastCueRef.current) {
        lastCueRef.current = cueKey;
        playAudioCue(packet.alert.audio_cue);
      }
    }
  };

  useEffect(() => {
    let ws: WebSocket | null = null;
    let closed = false;
    try {
      ws = new WebSocket(WS_URL);
      ws.onopen = () => {
        if (!closed) setWsConnected(true);
      };
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data) as TelemetryBundle;
          ingestPacket(parsed);
        } catch {
          // ignore malformed packet
        }
      };
      ws.onerror = () => {
        if (!closed) setWsConnected(false);
      };
      ws.onclose = () => {
        if (!closed) setWsConnected(false);
      };
    } catch {
      setWsConnected(false);
    }
    return () => {
      closed = true;
      ws?.close();
    };
  }, []);

  useEffect(() => {
    if (wsConnected || !cfg.running) return;
    const timer = window.setInterval(() => {
      frameRef.current += 1;
      eventRef.current += 1;
      ingestPacket(buildLocalMockPacket(cfgRef.current, frameRef.current, eventRef.current));
    }, 650);
    return () => window.clearInterval(timer);
  }, [wsConnected, cfg.running, audioEnabled]);

  useEffect(() => {
    if (wsConnected || !replayActive) return;
    const seq: Array<{
      tiltDeg: number;
      terrainClass: TerrainClass;
      targetDistanceM: number;
      cameraStatus: 'ok' | 'occluded';
      imuStatus: 'ok' | 'disconnected';
      calibrated: boolean;
    }> = [
      { tiltDeg: 0, terrainClass: 'normal', targetDistanceM: 1.0, cameraStatus: 'ok', imuStatus: 'ok', calibrated: true },
      { tiltDeg: 10, terrainClass: 'pothole', targetDistanceM: 1.0, cameraStatus: 'ok', imuStatus: 'ok', calibrated: true },
      { tiltDeg: 20, terrainClass: 'step', targetDistanceM: 0.5, cameraStatus: 'ok', imuStatus: 'ok', calibrated: true },
      { tiltDeg: 10, terrainClass: 'pothole', targetDistanceM: 1.0, cameraStatus: 'occluded', imuStatus: 'ok', calibrated: true },
      { tiltDeg: 10, terrainClass: 'step', targetDistanceM: 1.0, cameraStatus: 'ok', imuStatus: 'disconnected', calibrated: true },
      { tiltDeg: -10, terrainClass: 'uneven_surface', targetDistanceM: 1.5, cameraStatus: 'ok', imuStatus: 'ok', calibrated: true },
    ];
    const timer = window.setInterval(() => {
      const step = seq[replayIdxRef.current % seq.length];
      replayIdxRef.current += 1;
      setCfg((prev) => ({
        ...prev,
        ...step,
        running: true,
        activeFaults: [
          ...(step.cameraStatus === 'occluded' ? ['camera_occluded'] : []),
          ...(step.imuStatus === 'disconnected' ? ['imu_disconnected'] : []),
        ],
      }));
    }, 3000);
    return () => window.clearInterval(timer);
  }, [wsConnected, replayActive]);

  const toggleReplay = () => {
    setReplayActive((prev) => {
      const next = !prev;
      if (wsConnected) {
        void fetch(`${API_BASE}/api/simulation/replay`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: next }),
        }).catch(() => undefined);
      }
      return next;
    });
  };

  const sendConfig = (patch: Partial<SimConfig>) => {
    setCfg((prev) => {
      const next = { ...prev, ...patch };
      if (wsConnected) {
        void fetch(`${API_BASE}/api/simulation/config`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            running: next.running,
            terrain_class: next.terrainClass,
            tilt_deg: next.tiltDeg,
            target_distance_m: next.targetDistanceM,
          }),
        }).catch(() => undefined);
      }
      return next;
    });
  };

  const triggerFault = (
    fault: 'camera_occluded' | 'camera_disconnected' | 'imu_disconnected' | 'calibration_missing' | 'clear'
  ) => {
    if (wsConnected) {
      void fetch(`${API_BASE}/api/simulation/fault`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fault }),
      }).catch(() => undefined);
    }
    setCfg((prev) => {
      if (fault === 'clear') {
        lastCueRef.current = '';
        return {
          ...prev,
          cameraStatus: 'ok',
          imuStatus: 'ok',
          calibrated: true,
          activeFaults: [],
        };
      }
      const nextFaults = prev.activeFaults.includes(fault) ? prev.activeFaults : [...prev.activeFaults, fault];
      return {
        ...prev,
        cameraStatus:
          fault === 'camera_occluded'
            ? 'occluded'
            : fault === 'camera_disconnected'
              ? 'disconnected'
              : prev.cameraStatus,
        imuStatus: fault === 'imu_disconnected' ? 'disconnected' : prev.imuStatus,
        calibrated: fault === 'calibration_missing' ? false : prev.calibrated,
        activeFaults: nextFaults,
      };
    });
  };

  const refreshAiStatus = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/ai/status`);
      if (!res.ok) return;
      const data = (await res.json()) as AIStatusResponse;
      setAiStatus(data);
      if (data.running) {
        setVideoFeedFailed(false);
      }
    } catch {
      setAiStatus(null);
    }
  };

  useEffect(() => {
    if (!wsConnected) {
      setAiStatus(null);
      return;
    }
    void refreshAiStatus();
    const timer = window.setInterval(() => {
      void refreshAiStatus();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [wsConnected]);

  const handleStartLiveAi = async () => {
    if (!wsConnected) {
      setAiError('Chưa kết nối Backend FastAPI (localhost:8000).');
      return;
    }
    const source = aiInputMode === 'replay_samples' ? 'replay_samples' : aiCustomSource.trim() || '0';
    setAiBusy(true);
    setAiError(null);
    setPhotoResult(null);
    setPhotoName(null);
    setVideoFeedFailed(false);
    try {
      const res = await fetch(`${API_BASE}/api/ai/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: aiBackend, source, conf: 0.25 }),
      });
      if (!res.ok) {
        const errText = await res.text();
        setAiError(`Không thể khởi động AI: ${errText || res.statusText}`);
      } else {
        const data = (await res.json()) as AIStatusResponse;
        setAiStatus(data);
        if (data.error) setAiError(data.error);
      }
    } catch {
      setAiError('Lỗi mạng khi gọi /api/ai/start.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleStopLiveAi = async () => {
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await fetch(`${API_BASE}/api/ai/stop`, { method: 'POST' });
      if (res.ok) {
        setAiStatus((await res.json()) as AIStatusResponse);
      }
    } catch {
      setAiError('Lỗi mạng khi gọi /api/ai/stop.');
    } finally {
      setAiBusy(false);
    }
  };

  const handlePhotoTestUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!wsConnected) {
      setAiError('Cần bật Backend FastAPI (localhost:8000) để chạy YOLO11n kiểm thử ảnh.');
      return;
    }
    setAiBusy(true);
    setAiError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
        reader.readAsDataURL(file);
      });
      const base64Body = dataUrl.includes(',') ? dataUrl.split(',', 2)[1] : dataUrl;
      const res = await fetch(`${API_BASE}/api/ai/infer-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          image_b64: base64Body,
          mode: aiBackend,
          conf: 0.25,
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        setAiError(`Lỗi infer ảnh: ${errText || res.statusText}`);
      } else {
        const result = (await res.json()) as AIInferImageResponse;
        setPhotoResult(result);
        setPhotoName(file.name);
      }
    } catch {
      setAiError('Không thể gửi ảnh tới /api/ai/infer-image.');
    } finally {
      setAiBusy(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const safetyMeta = SAFETY_STYLES[bundle.fusion.safety_state];
  const filteredAlerts =
    alertFilter === 'all' ? alerts : alerts.filter((a) => a.severity === alertFilter);
  const det = bundle.ai.detections[0];

  // Coordinates for 2D ground-plane geometry diagram (strictly 2D physics, NOT 3D Digital Twin)
  const mapDistToX = (m: number | null) => {
    if (m === null) return null;
    const clamped = Math.max(0.2, Math.min(2.4, m));
    return 70 + (clamped / 2.4) * 230;
  };
  const gtX = mapDistToX(cfg.targetDistanceM) ?? 165;
  const baseAX = mapDistToX(bundle.fusion.baseline_a_distance_m);
  const methodBX = mapDistToX(bundle.fusion.method_b_distance_m);

  return (
    <div className="bg-blueprint-grid min-h-screen text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        wsConnected={wsConnected}
        safetyState={bundle.fusion.safety_state}
        activeFaultsCount={cfg.activeFaults.length}
        alertCount={alerts.length}
        imuRateHz={bundle.iot.sample_rate_hz}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800 lg:hidden"
                aria-label="Mở menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              {!bundle.ai.is_mock ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/45 bg-emerald-950/45 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-200">
                    LIVE AI (YOLO11n V2) · IMU SIMULATED
                  </span>
                  <span className="hidden text-xs text-slate-400 xl:inline">
                    AI chạy mô hình thật ({bundle.ai_device_label || aiStatus?.device_label || 'local'}) · IMU đang mô phỏng
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-200">
                    DEMO / MOCK / PLACEHOLDER
                  </span>
                  <span className="hidden text-xs text-slate-400 xl:inline">
                    Dữ liệu mô phỏng kiểm thử kiến trúc AIoT — Không phải kết quả thực nghiệm thật
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                  wsConnected
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                }`}
              >
                {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {wsConnected ? 'WS Connected' : 'Local Mock'}
              </span>

              <button
                onClick={toggleReplay}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition ${
                  replayActive
                    ? 'border-violet-500/50 bg-violet-500/20 text-violet-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
                }`}
              >
                {replayActive ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {replayActive ? 'Dừng kịch bản' : 'Chạy kịch bản mẫu'}
              </button>

              <button
                onClick={() => setAudioEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium transition ${
                  audioEnabled
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
                }`}
              >
                {audioEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                {audioEnabled ? 'Audio: ON' : 'Audio: OFF'}
              </button>

              {cfg.activeFaults.length > 0 && (
                <button
                  onClick={() => triggerFault('clear')}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-200 hover:bg-emerald-500/25"
                >
                  <RotateCcw className="h-3 w-3" />
                  Khôi phục lỗi
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          {/* Horizontal 5-Step AIoT Process Bar */}
          <PipelineStepper
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            cameraStatus={bundle.ai.camera_status}
            imuStatus={bundle.iot.imu_status}
            calibrated={bundle.iot.calibrated}
            fusionStatus={bundle.fusion.fusion_status}
          />

          {/* Global Fail-Safe Banner */}
          <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${safetyMeta.bg}`}>
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{safetyMeta.label}</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-xs opacity-90">
              <span>reason: {bundle.fusion.reason_code}</span>
              <span>·</span>
              <span>cue: {bundle.alert.audio_cue}</span>
            </div>
          </div>

          {/* 1. LIVE EXPERIMENT */}
          {activeTab === 'live' && (
            <div className="space-y-5">
              {/* Top KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Baseline A · Fixed Angle
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-slate-100">
                    {bundle.fusion.baseline_a_distance_m !== null
                      ? `${bundle.fusion.baseline_a_distance_m.toFixed(3)} m`
                      : 'unavailable'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">Không bù góc nghiêng IMU</div>
                </div>

                <div className="glass-panel rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-cyan-300">
                    Method B · Camera + IMU
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-white">
                    {bundle.fusion.method_b_distance_m !== null
                      ? `${bundle.fusion.method_b_distance_m.toFixed(3)} m`
                      : 'unavailable'}
                  </div>
                  <div className="mt-1 text-[11px] text-cyan-200/80">
                    pitch hiển thị: {radToDeg(bundle.fusion.tilt_pitch_rad)}
                  </div>
                </div>

                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Target Distance (Demo)
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-300">
                    {cfg.targetDistanceM.toFixed(2)} m
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    sync_delta: {bundle.fusion.sync_delta_ms ?? '—'} ms
                  </div>
                </div>

                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Terrain Class (4 Classes)
                  </div>
                  <div className="mt-1.5 font-mono text-xl font-bold text-white">
                    {bundle.fusion.terrain_class}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    frame #{bundle.ai.frame_id} · {bundle.ai.inference_latency_ms ?? '—'} ms
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Left 2 cols: Viewport + 2D Ground-Plane Diagram */}
                <div className="space-y-5 lg:col-span-2">
                  <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                        <Camera className="h-4 w-4 text-cyan-400" />
                        <span>
                          {photoResult
                            ? `RGB Camera Viewport — Kết quả test ảnh (${photoName || 'image'})`
                            : aiStatus?.running && bundle.ai.camera_status === 'ok'
                              ? `RGB Camera Viewport (LIVE AI · ${aiStatus.active_backend || aiStatus.mode})`
                              : 'RGB Camera Viewport (Simulated Placeholder)'}
                        </span>
                      </div>
                      {!bundle.ai.is_mock || photoResult ? (
                        <span className="rounded-md border border-emerald-500/40 bg-emerald-950/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-200">
                          {photoResult ? 'REAL YOLO11n V2 PHOTO TEST' : `LIVE AI · ${aiStatus?.device_label || bundle.ai_device_label || 'local'}`}
                        </span>
                      ) : (
                        <span className="rounded-md border border-amber-500/30 bg-amber-950/30 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                          MOCK / PLACEHOLDER
                        </span>
                      )}
                    </div>

                    {/* Compact Live AI & 1-Click Photo Test Control Bar */}
                    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5 text-xs">
                      <select
                        value={aiInputMode}
                        onChange={(e) => {
                          const next = e.target.value as 'sim' | 'replay_samples' | 'custom';
                          setAiInputMode(next);
                          if (next === 'sim' && aiStatus?.running) {
                            void handleStopLiveAi();
                          }
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                        aria-label="Chế độ nguồn AI"
                      >
                        <option value="sim">Simulation</option>
                        <option value="replay_samples">Real AI: Replay Samples</option>
                        <option value="custom">Real AI: Webcam / Phone URL</option>
                      </select>

                      <select
                        value={aiBackend}
                        onChange={(e) => setAiBackend(e.target.value as AIBackendMode)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                        aria-label="Backend AI"
                      >
                        <option value="auto">auto</option>
                        <option value="yolo_pt">yolo_pt (640 CUDA/PT)</option>
                        <option value="yolo_onnx">yolo_onnx (640 FP32 CPU)</option>
                        <option value="yolo_onnx_edge">yolo_onnx_edge (416 INT8)</option>
                      </select>

                      {aiInputMode === 'custom' && (
                        <input
                          type="text"
                          value={aiCustomSource}
                          onChange={(e) => setAiCustomSource(e.target.value)}
                          placeholder="0 hoặc http://192.168.x.x:8080/video"
                          className="min-w-[190px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500"
                        />
                      )}

                      {aiInputMode !== 'sim' && (
                        <button
                          onClick={() => void (aiStatus?.running ? handleStopLiveAi() : handleStartLiveAi())}
                          disabled={aiBusy || !wsConnected}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold transition disabled:opacity-50 ${
                            aiStatus?.running
                              ? 'border-rose-500/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                              : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                          }`}
                        >
                          {aiStatus?.running ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                          {aiStatus?.running ? 'Stop Live AI' : 'Start Live AI'}
                        </button>
                      )}

                      <label
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/45 bg-cyan-500/15 px-3 py-1.5 font-semibold text-cyan-100 transition hover:bg-cyan-500/25 ${
                          aiBusy ? 'pointer-events-none opacity-50' : ''
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>Test ảnh thật</span>
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => void handlePhotoTestUpload(e.target.files?.[0])}
                        />
                      </label>

                      {photoResult && (
                        <button
                          onClick={() => {
                            setPhotoResult(null);
                            setPhotoName(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-300 hover:bg-slate-800"
                        >
                          <X className="h-3 w-3" />
                          Quay lại stream
                        </button>
                      )}
                    </div>

                    {aiError && (
                      <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                        {aiError}
                      </div>
                    )}

                    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950">
                      {photoResult ? (
                        <div className="relative h-full w-full">
                          <img
                            src={`data:image/jpeg;base64,${photoResult.annotated_image_b64}`}
                            alt={`Kết quả suy luận ${photoName || 'ảnh thật'}`}
                            className="h-full w-full object-contain bg-slate-950"
                          />
                          <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700/80 bg-slate-950/88 px-3 py-2 text-xs backdrop-blur">
                            <div className="flex flex-wrap items-center gap-2 font-mono">
                              <span className="font-semibold text-cyan-300">{photoResult.primary_terrain_class}</span>
                              <span className="text-slate-400">
                                conf:{' '}
                                {photoResult.ai.detections[0]
                                  ? `${(photoResult.ai.detections[0].confidence * 100).toFixed(1)}%`
                                  : 'N/A (0 dets)'}
                              </span>
                              <span className="text-slate-400">
                                {photoResult.ai.inference_latency_ms !== null
                                  ? `${photoResult.ai.inference_latency_ms.toFixed(1)} ms`
                                  : '—'}
                              </span>
                              <span className="text-amber-200">
                                dist: {photoResult.estimated_distance_m !== null ? `${photoResult.estimated_distance_m.toFixed(2)} m` : '—'}
                              </span>
                            </div>
                            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-100">
                              {photoResult.safety_state}
                            </span>
                          </div>
                        </div>
                      ) : aiStatus?.running && bundle.ai.camera_status === 'ok' && !videoFeedFailed ? (
                        <img
                          src={`${API_BASE}/api/ai/video_feed`}
                          alt="NervousWalk Live AI Feed"
                          className="h-full w-full object-contain bg-slate-950"
                          onError={() => setVideoFeedFailed(true)}
                        />
                      ) : bundle.ai.camera_status === 'ok' ? (
                        <svg viewBox="0 0 640 360" className="h-full w-full">
                          <defs>
                            <linearGradient id="groundGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#0f172a" />
                              <stop offset="100%" stopColor="#1e293b" />
                            </linearGradient>
                          </defs>
                          <rect width="640" height="360" fill="url(#groundGrad)" />
                          <line x1="0" y1="110" x2="640" y2="110" stroke="#334155" strokeDasharray="6 6" />
                          <line x1="220" y1="110" x2="40" y2="360" stroke="#1e293b" />
                          <line x1="320" y1="110" x2="320" y2="360" stroke="#1e293b" />
                          <line x1="420" y1="110" x2="600" y2="360" stroke="#1e293b" />
                          <text x="16" y="28" fill={!bundle.ai.is_mock ? '#6ee7b7' : '#fbbf24'} fontSize="12" fontFamily="monospace">
                            {!bundle.ai.is_mock
                              ? 'LIVE AI (YOLO11n V2) · IMU SIMULATED'
                              : 'DEMO / MOCK / PLACEHOLDER · NOT REAL CAMERA FEED'}
                          </text>
                          {det && (
                            <g>
                              <rect
                                x={det.bbox_norm.x * 640}
                                y={det.bbox_norm.y * 360}
                                width={det.bbox_norm.w * 640}
                                height={det.bbox_norm.h * 360}
                                fill="rgba(244,63,94,0.14)"
                                stroke="#fb7185"
                                strokeWidth="2.5"
                                rx="6"
                              />
                              <text
                                x={det.bbox_norm.x * 640 + 8}
                                y={det.bbox_norm.y * 360 - 8}
                                fill="#fda4af"
                                fontSize="13"
                                fontFamily="monospace"
                              >
                                {det.terrain_class} · conf:{' '}
                                {!bundle.ai.is_mock
                                  ? `${(det.confidence * 100).toFixed(1)}%`
                                  : 'N/A (placeholder)'}
                              </text>
                            </g>
                          )}
                        </svg>
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-400">
                          <CameraOff className="h-10 w-10 text-amber-400" />
                          <div className="font-mono text-sm font-semibold text-amber-200">
                            camera_status: {bundle.ai.camera_status.toUpperCase()}
                          </div>
                          <p className="text-xs text-slate-400">
                            Hệ thống phát trạng thái <span className="font-mono">unavailable</span> (không suy đoán đường an toàn).
                          </p>
                        </div>
                      )}
                    </div>
                    {photoResult && (
                      <div className="mt-2.5 text-xs text-slate-300">
                        <span className="font-semibold text-cyan-300">Cảnh báo: </span>
                        {photoResult.message}
                      </div>
                    )}
                  </div>

                  {/* 2D Ground-Plane Geometry Visualization */}
                  <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-white">
                        Minh họa hình học 2D mặt phẳng đất (Baseline A vs Method B)
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">
                        h = 1.0 m · tilt = {cfg.tiltDeg > 0 ? `+${cfg.tiltDeg}°` : `${cfg.tiltDeg}°`}
                      </span>
                    </div>
                    <svg viewBox="0 0 340 135" className="h-36 w-full rounded-xl border border-slate-800 bg-slate-950/90">
                      {/* Ground plane */}
                      <line x1="25" y1="108" x2="320" y2="108" stroke="#334155" strokeWidth="2" />
                      {/* Cane pole */}
                      <line x1="70" y1="108" x2="70" y2="28" stroke="#94a3b8" strokeWidth="3" strokeLinecap="round" />
                      <circle cx="70" cy="28" r="5" fill="#38bdf8" />
                      <text x="20" y="24" fill="#94a3b8" fontSize="9" fontFamily="monospace">
                        Camera (1.0m)
                      </text>
                      {/* Ground truth marker */}
                      <circle cx={gtX} cy="108" r="4.5" fill="#34d399" />
                      <text x={gtX - 18} y="124" fill="#34d399" fontSize="9" fontFamily="monospace">
                        GT {cfg.targetDistanceM.toFixed(1)}m
                      </text>
                      {/* Baseline A ray */}
                      {baseAX !== null && (
                        <>
                          <line
                            x1="70"
                            y1="28"
                            x2={baseAX}
                            y2="108"
                            stroke="#fb7185"
                            strokeWidth="1.5"
                            strokeDasharray="4 4"
                          />
                          <circle cx={baseAX} cy="108" r="3.5" fill="#fb7185" />
                          <text x={Math.min(265, Math.max(82, baseAX - 16))} y="96" fill="#fda4af" fontSize="9" fontFamily="monospace">
                            A: {bundle.fusion.baseline_a_distance_m?.toFixed(2)}m
                          </text>
                        </>
                      )}
                      {/* Method B ray */}
                      {methodBX !== null && (
                        <>
                          <line x1="70" y1="28" x2={methodBX} y2="108" stroke="#38bdf8" strokeWidth="2" />
                          <circle cx={methodBX} cy="108" r="3.5" fill="#38bdf8" />
                          <text x={Math.min(265, Math.max(82, methodBX - 16))} y="82" fill="#7dd3fc" fontSize="9" fontFamily="monospace">
                            B: {bundle.fusion.method_b_distance_m?.toFixed(2)}m
                          </text>
                        </>
                      )}
                    </svg>
                  </div>
                </div>

                {/* Right Col: Controls + Fault Injection */}
                <div className="space-y-4">
                  <div className="glass-panel space-y-4 rounded-2xl border border-slate-800/90 p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                        <Sliders className="h-4 w-4 text-cyan-400" />
                        Tham số mô phỏng
                      </h3>
                      <button
                        onClick={() => sendConfig({ running: !cfg.running })}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs hover:bg-slate-800"
                      >
                        {cfg.running ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        {cfg.running ? 'Pause' : 'Resume'}
                      </button>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Lớp địa hình (4 lớp V1)</label>
                      <select
                        value={cfg.terrainClass}
                        onChange={(e) => sendConfig({ terrainClass: e.target.value as TerrainClass })}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                      >
                        {Object.entries(TERRAIN_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-400">
                        <span>Góc nghiêng IMU (hiển thị °)</span>
                        <span className="font-mono text-cyan-300">
                          {cfg.tiltDeg > 0 ? `+${cfg.tiltDeg}°` : `${cfg.tiltDeg}°`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-20}
                        max={20}
                        step={5}
                        value={cfg.tiltDeg}
                        onChange={(e) => sendConfig({ tiltDeg: Number(e.target.value) })}
                        className="w-full accent-cyan-400"
                      />
                      <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                        <span>-20°</span>
                        <span>-10°</span>
                        <span>0°</span>
                        <span>+10°</span>
                        <span>+20°</span>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-400">
                        <span>Khoảng cách mục tiêu (m)</span>
                        <span className="font-mono text-emerald-300">{cfg.targetDistanceM.toFixed(1)} m</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={1.5}
                        step={0.5}
                        value={cfg.targetDistanceM}
                        onChange={(e) => sendConfig({ targetDistanceM: Number(e.target.value) })}
                        className="w-full accent-emerald-400"
                      />
                      <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-500">
                        <span>0.5 m</span>
                        <span>1.0 m</span>
                        <span>1.5 m</span>
                      </div>
                    </div>
                  </div>

                  <div className="glass-panel space-y-2.5 rounded-2xl border border-amber-500/35 p-4">
                    <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-200">
                      <ShieldAlert className="h-4 w-4 text-amber-400" />
                      Giả lập sự cố (Fail-Safe Test)
                    </h3>
                    <p className="text-xs text-slate-400">
                      Kiểm chứng hệ thống chuyển ngay sang <code className="text-amber-300">unavailable / uncertain</code>.
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {[
                        { key: 'camera_occluded', label: 'Che camera' },
                        { key: 'camera_disconnected', label: 'Mất camera' },
                        { key: 'imu_disconnected', label: 'Ngắt IMU' },
                        { key: 'calibration_missing', label: 'Thiếu hiệu chuẩn' },
                      ].map((f) => {
                        const isActive = cfg.activeFaults.includes(f.key);
                        return (
                          <button
                            key={f.key}
                            onClick={() =>
                              triggerFault(
                                f.key as
                                  | 'camera_occluded'
                                  | 'camera_disconnected'
                                  | 'imu_disconnected'
                                  | 'calibration_missing'
                              )
                            }
                            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                              isActive
                                ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                                : 'border-slate-800 bg-slate-950/80 text-slate-200 hover:border-amber-500/50'
                            }`}
                          >
                            <span>{f.label}</span>
                            <span className="font-mono text-[11px] text-amber-300">{f.key}</span>
                          </button>
                        );
                      })}
                      <button
                        onClick={() => triggerFault('clear')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Đặt lại bình thường
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. SENSOR MONITOR */}
          {activeTab === 'sensors' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="glass-panel rounded-xl border border-slate-800/90 p-4">
                  <div className="text-xs text-slate-400">IMU Status</div>
                  <div className="mt-1 font-mono text-base font-bold text-white">{bundle.iot.imu_status}</div>
                </div>
                <div className="glass-panel rounded-xl border border-slate-800/90 p-4">
                  <div className="text-xs text-slate-400">Calibrated</div>
                  <div className="mt-1 font-mono text-base font-bold text-white">
                    {bundle.iot.calibrated ? 'true' : 'false'}
                  </div>
                </div>
                <div className="glass-panel rounded-xl border border-slate-800/90 p-4">
                  <div className="text-xs text-slate-400">Pitch (rad → UI °)</div>
                  <div className="mt-1 font-mono text-base font-bold text-cyan-300">
                    {bundle.iot.pitch_rad ?? '—'} rad ({radToDeg(bundle.iot.pitch_rad)})
                  </div>
                </div>
                <div className="glass-panel rounded-xl border border-slate-800/90 p-4">
                  <div className="text-xs text-slate-400">Sample Rate</div>
                  <div className="mt-1 font-mono text-base font-bold text-white">{bundle.iot.sample_rate_hz} Hz</div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Sparkline values={axHistory} label="Accel X (accel_mps2.x)" unit="m/s²" color="#38bdf8" />
                <Sparkline values={azHistory} label="Accel Z (accel_mps2.z)" unit="m/s²" color="#34d399" />
                <Sparkline values={pitchHistory} label="Pitch (UI display °)" unit="°" color="#fbbf24" />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Accelerometer (`m/s²`) & Gyroscope (`rad/s`)
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <div key={axis} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                        <div className="text-[10px] uppercase text-slate-500">a_{axis} (m/s²)</div>
                        <div className="mt-1 text-sm font-semibold text-cyan-200">
                          {bundle.iot.accel_mps2[axis].toFixed(3)}
                        </div>
                        <div className="mt-2 text-[10px] uppercase text-slate-500">g_{axis} (rad/s)</div>
                        <div className="mt-0.5 text-sm font-semibold text-emerald-200">
                          {bundle.iot.gyro_radps[axis].toFixed(4)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="mb-2 text-xs font-semibold text-slate-300">Latest `iot_imu` JSON Packet</div>
                  <pre className="max-h-56 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-slate-300">
                    {JSON.stringify(bundle.iot, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* 3. SAFETY / ALERT STREAM */}
          {activeTab === 'alerts' && (
            <div className="space-y-4">
              <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 p-4">
                <div>
                  <h2 className="text-base font-semibold text-white">Safety / Alert Event Stream</h2>
                  <p className="text-xs text-slate-400">
                    Ghi nhận sự kiện theo `alert_event.schema.json` · Không bao giờ phát "Đường an toàn".
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(['all', 'critical', 'warning', 'uncertain', 'info'] as const).map((sev) => (
                    <button
                      key={sev}
                      onClick={() => setAlertFilter(sev)}
                      className={`rounded-full border px-3 py-1 font-medium capitalize transition ${
                        alertFilter === sev
                          ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-100'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sev}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {filteredAlerts.map((a) => (
                  <div
                    key={`${a.event_id}-${a.timestamp_ms}`}
                    className="glass-panel flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-800/90 p-3.5 text-sm"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-300">{a.event_id}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] uppercase text-cyan-300">
                          {a.severity}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                          {a.safety_state}
                        </span>
                        <span className="font-mono text-slate-500">cue: {a.audio_cue}</span>
                      </div>
                      <p className="text-slate-200">{a.message}</p>
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      <div>{a.timestamp_ms} ms</div>
                      {a.distance_m !== null && (
                        <div className="text-right text-slate-200">{a.distance_m.toFixed(2)} m</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. EXPERIMENT RESULTS */}
          {activeTab === 'results' && <ExperimentResultsView wsConnected={wsConnected} />}

          {/* 5. SYSTEM STATUS */}
          {activeTab === 'status' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="glass-panel space-y-3 rounded-2xl border border-slate-800/90 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">Trạng thái module hệ thống</h2>
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400">
                    <Activity className="h-3.5 w-3.5 text-cyan-400" />
                    Runtime Diagnostics
                  </span>
                </div>
                {[
                  { name: 'RGB Camera Input', ok: bundle.ai.camera_status === 'ok', detail: bundle.ai.camera_status },
                  { name: 'ESP32 + MPU6050 IMU', ok: bundle.iot.imu_status === 'ok', detail: bundle.iot.imu_status },
                  {
                    name: 'Calibration Matrix',
                    ok: bundle.iot.calibrated,
                    detail: bundle.iot.calibrated ? 'loaded' : 'missing',
                  },
                  {
                    name: 'Fusion Engine',
                    ok: bundle.fusion.fusion_status === 'valid',
                    detail: bundle.fusion.fusion_status,
                  },
                  {
                    name: 'FastAPI WebSocket',
                    ok: wsConnected,
                    detail: wsConnected ? 'connected' : 'offline (local mock active)',
                  },
                  { name: 'Local Audio Cue', ok: audioEnabled, detail: audioEnabled ? 'armed' : 'muted' },
                ].map((m) => (
                  <div
                    key={m.name}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-sm"
                  >
                    <span className="text-slate-200">{m.name}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono text-xs ${
                        m.ok ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {m.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                      {m.detail}
                    </span>
                  </div>
                ))}
              </div>

              <div className="glass-panel space-y-4 rounded-2xl border border-slate-800/90 p-5">
                <h2 className="text-base font-semibold text-white">Biên phạm vi NervousWalk V1</h2>
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">IN SCOPE</h3>
                  <ul className="space-y-1 text-xs text-slate-300">
                    <li>• RGB camera/video + 4 lớp địa hình (`normal`, `uneven_surface`, `pothole`, `step`)</li>
                    <li>• ESP32 + MPU6050 IMU streaming kèm timestamp (`ms`, `m/s²`, `rad/s`)</li>
                    <li>• Laptop AI inference + hiệu chỉnh hình học mặt phẳng đất có điều kiện</li>
                    <li>• Cảnh báo âm thanh cục bộ + FastAPI WebSocket + Dashboard 5 màn hình</li>
                  </ul>
                </div>
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
                    OUT OF SCOPE (KHÔNG XÂY)
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-400">
                    <li>• 3D Digital Twin phòng/nhà, bảng điểm an toàn (28→58)</li>
                    <li>• GPS tracking & SOS calling</li>
                    <li>• Mobile apps (iOS/Android), patient accounts/EHR</li>
                    <li>• Robotic balancing/exoskeleton & clinical safety claims</li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* 6. ARCHITECTURE TAB */}
          {activeTab === 'architecture' && <ArchitectureView bundle={bundle} />}
        </main>
      </div>
    </div>
  );
}
