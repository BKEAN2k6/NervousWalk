import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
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
import { CaneGeometry3D } from './components/CaneGeometry3D';
import { ExperimentResultsView } from './components/ExperimentResultsView';
import { NervousWalkLogo } from './components/NervousWalkLogo';
import { OverviewView } from './components/OverviewView';
import { PipelineStepper } from './components/PipelineStepper';
import { Sparkline } from './components/Sparkline';
import { StripMenu } from './components/StripMenu';
import { API_BASE, WS_URL } from './lib/config';
import { buildLocalMockPacket, playAudioCue, radToDeg, unlockAudio } from './lib/simulator';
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
  const [activeTab, setActiveTab] = useState<TabId>('overview');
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
  const audioEnabledRef = useRef(audioEnabled);
  const lastCueRef = useRef<string>('');
  cfgRef.current = cfg;
  audioEnabledRef.current = audioEnabled;

  const [bundle, setBundle] = useState<TelemetryBundle>(() => buildLocalMockPacket(INITIAL_CFG, 1, 1));
  const [alerts, setAlerts] = useState<Array<AlertEventPacket & { repeatCount?: number }>>([
    { ...bundle.alert, repeatCount: 1 },
  ]);
  const [axHistory, setAxHistory] = useState<number[]>([]);
  const [azHistory, setAzHistory] = useState<number[]>([]);
  const [pitchHistory, setPitchHistory] = useState<number[]>([]);

  const ingestPacket = (packet: TelemetryBundle, fromServer = false) => {
    setBundle(packet);
    if (fromServer) {
      setCfg((prev) => {
        const nextTilt =
          packet.iot.pitch_rad !== null
            ? Math.max(-20, Math.min(20, Math.round((packet.iot.pitch_rad * 180) / Math.PI)))
            : prev.tiltDeg;
        const nextDist =
          packet.fusion.ground_truth_distance_m !== null
            ? Number(packet.fusion.ground_truth_distance_m.toFixed(1))
            : prev.targetDistanceM;
        const nextTerrain =
          packet.fusion.terrain_class !== 'unknown'
            ? packet.fusion.terrain_class
            : prev.terrainClass;
        return {
          ...prev,
          tiltDeg: nextTilt,
          targetDistanceM: nextDist,
          terrainClass: nextTerrain,
          cameraStatus: packet.ai.camera_status,
          imuStatus: packet.iot.imu_status,
          calibrated: packet.iot.calibrated,
          activeFaults: packet.active_faults ?? prev.activeFaults,
        };
      });
    }
    setAlerts((prev) => {
      const head = prev[0];
      if (
        head &&
        head.safety_state === packet.alert.safety_state &&
        head.severity === packet.alert.severity &&
        head.terrain_class === packet.alert.terrain_class &&
        head.message === packet.alert.message
      ) {
        const updated = {
          ...packet.alert,
          repeatCount: (head.repeatCount ?? 1) + 1,
        };
        return [updated, ...prev.slice(1)];
      }
      return [{ ...packet.alert, repeatCount: 1 }, ...prev].slice(0, 40);
    });
    setAxHistory((prev) => [...prev.slice(-29), packet.iot.accel_mps2.x]);
    setAzHistory((prev) => [...prev.slice(-29), packet.iot.accel_mps2.z]);
    setPitchHistory((prev) => [
      ...prev.slice(-29),
      packet.iot.pitch_rad !== null ? (packet.iot.pitch_rad * 180) / Math.PI : 0,
    ]);
    if (audioEnabledRef.current && packet.alert.audio_cue !== 'none') {
      const cueKey = `${packet.alert.safety_state}-${packet.alert.audio_cue}-${packet.alert.terrain_class}`;
      if (cueKey !== lastCueRef.current) {
        lastCueRef.current = cueKey;
        playAudioCue(packet.alert.audio_cue);
      }
    } else if (packet.alert.audio_cue === 'none') {
      lastCueRef.current = '';
    }
  };

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let closed = false;

    // Wake up Render free instance immediately on page load
    void fetch(`${API_BASE}/api/health`).catch(() => undefined);

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(WS_URL);
        ws.onopen = () => {
          if (!closed) setWsConnected(true);
        };
        ws.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(ev.data) as TelemetryBundle;
            ingestPacket(parsed, true);
          } catch {
            // ignore malformed packet
          }
        };
        ws.onerror = () => {
          if (!closed) setWsConnected(false);
        };
        ws.onclose = () => {
          if (!closed) {
            setWsConnected(false);
            retryTimer = window.setTimeout(connect, 4000);
          }
        };
      } catch {
        setWsConnected(false);
        if (!closed) {
          retryTimer = window.setTimeout(connect, 4000);
        }
      }
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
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
    }, 6000);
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
      setAiError(`Đang kết nối Backend FastAPI (${API_BASE})... Nếu Render đang ngủ, chờ ~30s rồi thử lại.`);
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
      setAiError(`Đang kết nối Backend FastAPI (${API_BASE}) để chạy YOLO11n kiểm thử ảnh. Chờ nhãn chuyển xanh "WS Connected" rồi thử lại.`);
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
        if (audioEnabledRef.current) {
          if (result.safety_state === 'warning') {
            playAudioCue(
              result.estimated_distance_m !== null && result.estimated_distance_m <= 1.0
                ? 'rapid_beep'
                : 'double_beep'
            );
          } else if (result.safety_state === 'uncertain' || result.safety_state === 'unavailable') {
            playAudioCue('fault_tone');
          }
        }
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

  return (
    <div className="bg-blueprint-grid min-h-screen text-slate-100">
      <div className="flex min-h-screen flex-col">
        {/* Top Utility Header + Horizontal StripMenu */}
        <header className="sticky top-0 z-20 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2.5">
                <NervousWalkLogo className="h-9 w-9 shrink-0 shadow-sm shadow-cyan-950" />
                <div className="flex items-center gap-1.5">
                  <span className="text-base font-bold tracking-tight text-white">NervousWalk</span>
                  <span className="rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
                    V1
                  </span>
                </div>
              </div>
              {!bundle.ai.is_mock ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/45 bg-emerald-950/45 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-200">
                  LIVE AI (YOLO11n V2) · IMU SIMULATED
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-950/40 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                  DEMO / MOCK / PLACEHOLDER
                </span>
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
                onClick={() => {
                  setAudioEnabled((prev) => {
                    const next = !prev;
                    if (next) {
                      lastCueRef.current = '';
                      unlockAudio();
                    }
                    return next;
                  });
                }}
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

          <StripMenu
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            activeFaultsCount={cfg.activeFaults.length}
            alertCount={alerts.length}
          />
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          {/* 0. OVERVIEW SHOWCASE (Default landing page for judges) */}
          {activeTab === 'overview' && (
            <OverviewView onSelectTab={setActiveTab} wsConnected={wsConnected} />
          )}

          {/* Horizontal 5-Step AIoT Process Bar & Fail-Safe Banner (shown on operational tabs) */}
          {activeTab !== 'overview' && (
            <>
              <PipelineStepper
                activeTab={activeTab}
                onSelectTab={setActiveTab}
                cameraStatus={bundle.ai.camera_status}
                imuStatus={bundle.iot.imu_status}
                calibrated={bundle.iot.calibrated}
                fusionStatus={bundle.fusion.fusion_status}
              />

              {/* Global Fail-Safe Banner (syncs with Real Photo Test when active) */}
              {(() => {
                const activeBanner = photoResult ? SAFETY_STYLES[photoResult.safety_state] : safetyMeta;
                return (
                  <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${activeBanner.bg}`}>
                    <div className="flex items-center gap-2.5 text-sm font-semibold">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>{photoResult ? photoResult.message : activeBanner.label}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs opacity-90">
                      <span>{photoResult ? 'source: REAL YOLO11n PHOTO TEST' : `reason: ${bundle.fusion.reason_code}`}</span>
                      <span>·</span>
                      <span>{photoResult ? `state: ${photoResult.safety_state}` : `cue: ${bundle.alert.audio_cue}`}</span>
                    </div>
                  </div>
                );
              })()}
            </>
          )}

          {/* 1. LIVE EXPERIMENT */}
          {activeTab === 'live' && (
            <div className="space-y-5">
              {/* Top KPI Cards (synced with Real Photo Test when photoResult is active) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    {photoResult ? 'Photo Est. Distance' : 'Baseline A · Fixed Angle'}
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-slate-100">
                    {photoResult
                      ? photoResult.estimated_distance_m !== null
                        ? `${photoResult.estimated_distance_m.toFixed(2)} m`
                        : '—'
                      : bundle.fusion.baseline_a_distance_m !== null
                        ? `${bundle.fusion.baseline_a_distance_m.toFixed(3)} m`
                        : 'unavailable'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {photoResult ? 'Kết quả từ ảnh test thật (YOLO11n)' : 'Không bù góc nghiêng IMU'}
                  </div>
                </div>

                <div className="glass-panel rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-cyan-300">
                    {photoResult ? 'AI Confidence (Top-1)' : 'Method B · Camera + IMU'}
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-white">
                    {photoResult
                      ? photoResult.ai.detections[0]
                        ? `${(photoResult.ai.detections[0].confidence * 100).toFixed(1)}%`
                        : '0 detections'
                      : bundle.fusion.method_b_distance_m !== null
                        ? `${bundle.fusion.method_b_distance_m.toFixed(3)} m`
                        : 'unavailable'}
                  </div>
                  <div className="mt-1 text-[11px] text-cyan-200/80">
                    {photoResult
                      ? 'Ảnh tĩnh · không có IMU live'
                      : `pitch hiển thị: ${radToDeg(bundle.fusion.tilt_pitch_rad)}`}
                  </div>
                </div>

                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    {photoResult ? 'Inference Latency' : 'Target Distance (Demo)'}
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-300">
                    {photoResult
                      ? photoResult.ai.inference_latency_ms !== null
                        ? `${photoResult.ai.inference_latency_ms.toFixed(1)} ms`
                        : '—'
                      : `${cfg.targetDistanceM.toFixed(2)} m`}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {photoResult ? 'Render Free CPU · ONNX INT8' : `sync_delta: ${bundle.fusion.sync_delta_ms ?? '—'} ms`}
                  </div>
                </div>

                <div className="glass-panel rounded-2xl border border-slate-800/90 p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Terrain Class (V1: 4 Classes)
                  </div>
                  <div className="mt-1.5 font-mono text-xl font-bold text-white">
                    {photoResult ? photoResult.primary_terrain_class : bundle.fusion.terrain_class}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {photoResult
                      ? `${photoResult.ai.detections.length} detection(s) · V1 chỉ gồm 4 lớp địa hình`
                      : `frame #${bundle.ai.frame_id} · ${bundle.ai.inference_latency_ms ?? '—'} ms`}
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

                  {/* Interactive Minimalist 3D Cane + IMU + Ray Simulation */}
                  <CaneGeometry3D
                    tiltDeg={cfg.tiltDeg}
                    targetDistanceM={cfg.targetDistanceM}
                    baselineAM={bundle.fusion.baseline_a_distance_m}
                    methodBM={bundle.fusion.method_b_distance_m}
                    terrainClass={cfg.terrainClass}
                    cameraStatus={bundle.ai.camera_status}
                    imuStatus={bundle.iot.imu_status}
                    calibrated={bundle.iot.calibrated}
                    onChangeTiltDeg={(deg) => sendConfig({ tiltDeg: deg })}
                    onChangeDistanceM={(dist) => sendConfig({ targetDistanceM: dist })}
                  />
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
                        {(a.repeatCount ?? 1) > 1 && (
                          <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-200">
                            ×{a.repeatCount}
                          </span>
                        )}
                        <span className="font-mono text-slate-300">cue: {a.audio_cue}</span>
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
