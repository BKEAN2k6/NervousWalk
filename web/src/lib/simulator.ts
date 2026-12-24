import type {
  AudioCue,
  ExperimentRow,
  FusionStatus,
  SafetyState,
  Severity,
  SimConfig,
  TelemetryBundle,
} from '../types';

const CAMERA_HEIGHT_M = 1.0;
const GRAVITY_MPS2 = 9.81;

export function radToDeg(rad: number | null): string {
  if (rad === null) return '—';
  return `${((rad * 180) / Math.PI).toFixed(1)}°`;
}

export function buildLocalMockPacket(
  cfg: SimConfig,
  frameId: number,
  eventId: number
): TelemetryBundle {
  const nowMs = Date.now();
  const pitchRadNominal = (cfg.tiltDeg * Math.PI) / 180;
  const pitchRad = pitchRadNominal + (Math.random() - 0.5) * 0.008;
  const rollRad = (Math.random() - 0.5) * 0.016;
  const imuOk = cfg.imuStatus === 'ok';

  const trueDepression = Math.atan2(CAMERA_HEIGHT_M, cfg.targetDistanceM);
  const apparentDepression = trueDepression - (imuOk ? pitchRad : 0);

  let baselineA: number | null = null;
  let methodB: number | null = null;

  if (cfg.cameraStatus === 'ok') {
    if (apparentDepression > 0.08 && apparentDepression < Math.PI / 2 - 0.08) {
      baselineA = Number((CAMERA_HEIGHT_M / Math.tan(apparentDepression)).toFixed(3));
      if (imuOk && cfg.calibrated) {
        methodB = Number((CAMERA_HEIGHT_M / Math.tan(apparentDepression + pitchRad)).toFixed(3));
      }
    } else if (imuOk && cfg.calibrated) {
      methodB = Number(cfg.targetDistanceM.toFixed(3));
    }
  }

  let fusionStatus: FusionStatus = 'valid';
  let safetyState: SafetyState = 'caution';
  let severity: Severity = 'info';
  let audioCue: AudioCue = 'none';
  let reasonCode = 'NOMINAL_CAUTION';
  let message =
    'Chưa phát hiện hố/bậc rõ rệt trong khung hình mô phỏng — duy trì trạng thái thận trọng (không tuyên bố đường an toàn).';

  const distRef = methodB ?? baselineA;

  if (cfg.cameraStatus === 'disconnected') {
    fusionStatus = 'unavailable';
    safetyState = 'unavailable';
    severity = 'uncertain';
    audioCue = 'fault_tone';
    reasonCode = 'CAMERA_DISCONNECTED';
    message = 'Mất kết nối camera — trạng thái đường phía trước không khả dụng (unavailable).';
  } else if (cfg.cameraStatus === 'occluded') {
    fusionStatus = 'unavailable';
    safetyState = 'unavailable';
    severity = 'uncertain';
    audioCue = 'fault_tone';
    reasonCode = 'CAMERA_OCCLUDED';
    message = 'Camera bị che khuất — tạm ngừng kết luận hình học (unavailable).';
  } else if (!imuOk) {
    fusionStatus = 'uncertain';
    safetyState = 'uncertain';
    severity = 'uncertain';
    audioCue = 'fault_tone';
    reasonCode = `IMU_${cfg.imuStatus.toUpperCase()}`;
    message = 'IMU mất kết nối hoặc trễ — không đủ dữ liệu bù nghiêng (uncertain).';
  } else if (!cfg.calibrated) {
    fusionStatus = 'uncertain';
    safetyState = 'uncertain';
    severity = 'uncertain';
    audioCue = 'fault_tone';
    reasonCode = 'CALIBRATION_MISSING';
    message = 'Thiếu dữ liệu hiệu chuẩn (calibration) — kết quả khoảng cách chưa tin cậy (uncertain).';
  } else if (cfg.terrainClass === 'pothole' || cfg.terrainClass === 'step') {
    fusionStatus = 'valid';
    safetyState = 'warning';
    if (distRef !== null && distRef <= 1.0) {
      severity = 'critical';
      audioCue = 'rapid_beep';
      reasonCode = `HAZARD_CLOSE_${cfg.terrainClass.toUpperCase()}`;
      message = `Phát hiện ${cfg.terrainClass} ở cự ly gần (${distRef.toFixed(2)} m) — cảnh báo ưu tiên.`;
    } else {
      severity = 'warning';
      audioCue = 'double_beep';
      reasonCode = `HAZARD_AHEAD_${cfg.terrainClass.toUpperCase()}`;
      message = `Phát hiện ${cfg.terrainClass} phía trước — cần chú ý quan sát.`;
    }
  } else if (cfg.terrainClass === 'uneven_surface') {
    fusionStatus = 'valid';
    safetyState = 'caution';
    severity = 'warning';
    audioCue = 'double_beep';
    reasonCode = 'UNEVEN_SURFACE';
    message = 'Bề mặt gồ ghề phía trước — di chuyển thận trọng (caution).';
  }

  return {
    ai: {
      schema_version: '1.0',
      timestamp_ms: nowMs,
      frame_id: frameId,
      camera_status: cfg.cameraStatus,
      inference_latency_ms: cfg.cameraStatus === 'ok' ? Number((36 + Math.random() * 9).toFixed(1)) : null,
      data_source: 'simulation_placeholder',
      is_mock: true,
      detections:
        cfg.cameraStatus === 'ok' && cfg.terrainClass !== 'normal'
          ? [
              {
                terrain_class: cfg.terrainClass,
                confidence: 0.0,
                bbox_norm: {
                  x: 0.34,
                  y: Number(Math.max(0.28, Math.min(0.68, 0.72 - cfg.targetDistanceM * 0.18)).toFixed(3)),
                  w: 0.32,
                  h: 0.22,
                },
              },
            ]
          : [],
    },
    iot: {
      schema_version: '1.0',
      timestamp_ms: nowMs,
      device_id: 'esp32-mpu6050-local-sim',
      imu_status: cfg.imuStatus,
      calibrated: cfg.calibrated,
      sample_rate_hz: imuOk ? 50.0 : 0.0,
      accel_mps2: {
        x: imuOk ? Number((GRAVITY_MPS2 * Math.sin(pitchRad)).toFixed(3)) : 0,
        y: imuOk ? Number((GRAVITY_MPS2 * Math.sin(rollRad)).toFixed(3)) : 0,
        z: imuOk ? Number((GRAVITY_MPS2 * Math.cos(pitchRad)).toFixed(3)) : 0,
      },
      gyro_radps: {
        x: imuOk ? Number(((Math.random() - 0.5) * 0.04).toFixed(4)) : 0,
        y: imuOk ? Number(((Math.random() - 0.5) * 0.04).toFixed(4)) : 0,
        z: imuOk ? Number(((Math.random() - 0.5) * 0.02).toFixed(4)) : 0,
      },
      pitch_rad: imuOk ? Number(pitchRad.toFixed(5)) : null,
      roll_rad: imuOk ? Number(rollRad.toFixed(5)) : null,
      data_source: 'simulation_placeholder',
      is_mock: true,
    },
    fusion: {
      schema_version: '1.0',
      timestamp_ms: nowMs,
      fusion_status: fusionStatus,
      safety_state: safetyState,
      terrain_class: cfg.cameraStatus === 'ok' ? cfg.terrainClass : 'unknown',
      baseline_a_distance_m: baselineA,
      method_b_distance_m: methodB,
      ground_truth_distance_m: cfg.targetDistanceM,
      tilt_pitch_rad: imuOk ? Number(pitchRad.toFixed(5)) : null,
      calibration_applied: imuOk && cfg.calibrated && cfg.cameraStatus === 'ok',
      reason_code: reasonCode,
      sync_delta_ms: cfg.cameraStatus === 'ok' && imuOk ? Number((4 + Math.random() * 10).toFixed(1)) : null,
      data_source: 'simulation_placeholder',
      is_mock: true,
    },
    alert: {
      schema_version: '1.0',
      event_id: `evt-${String(eventId).padStart(6, '0')}`,
      timestamp_ms: nowMs,
      severity,
      safety_state: safetyState,
      terrain_class: cfg.cameraStatus === 'ok' ? cfg.terrainClass : 'unknown',
      distance_m: distRef,
      audio_cue: audioCue,
      message,
      data_source: 'simulation_placeholder',
      is_mock: true,
    },
    active_faults: [...cfg.activeFaults],
  };
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/** Unlock/resume the shared Web AudioContext inside a direct user click gesture. */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
  // Play a short subtle confirmation ping so the user knows audio is active
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  } catch {
    // ignore
  }
}

export function playAudioCue(cue: AudioCue): void {
  if (cue === 'none' || typeof window === 'undefined') return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;
    const patterns: Record<Exclude<AudioCue, 'none'>, Array<[number, number, number]>> = {
      double_beep: [
        [0, 0.09, 660],
        [0.15, 0.09, 660],
      ],
      rapid_beep: [
        [0, 0.07, 880],
        [0.11, 0.07, 880],
        [0.22, 0.07, 880],
      ],
      fault_tone: [
        [0, 0.18, 300],
        [0.24, 0.18, 240],
      ],
    };
    for (const [offset, dur, freq] of patterns[cue]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = cue === 'fault_tone' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.22, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.01);
    }
  } catch {
    // Ignore browser autoplay restrictions
  }
}

export function parseExperimentCsv(csvText: string): ExperimentRow[] {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const header = lines[0].split(',').map((s) => s.trim());
  const idxTilt = header.indexOf('tilt_deg');
  const idxGt = header.indexOf('ground_truth_m');
  const idxA = header.indexOf('baseline_a_m');
  const idxB = header.indexOf('method_b_m');
  const idxClass = header.indexOf('terrain_class');
  if (idxTilt === -1 || idxGt === -1) return [];

  const rows: ExperimentRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((s) => s.trim());
    if (!cols.length || !cols[idxTilt]) continue;
    const tilt = Number(cols[idxTilt]);
    const gt = Number(cols[idxGt]);
    const a = idxA >= 0 && cols[idxA] !== '' ? Number(cols[idxA]) : null;
    const b = idxB >= 0 && cols[idxB] !== '' ? Number(cols[idxB]) : null;
    if (Number.isNaN(tilt) || Number.isNaN(gt)) continue;
    rows.push({
      tilt_deg: tilt,
      ground_truth_m: gt,
      baseline_a_m: a !== null && !Number.isNaN(a) ? a : null,
      method_b_m: b !== null && !Number.isNaN(b) ? b : null,
      terrain_class: idxClass >= 0 ? cols[idxClass] || 'unknown' : 'unknown',
    });
  }
  return rows;
}

export function calcMaeRmse(pairs: Array<[number, number]>): { mae: number | null; rmse: number | null; n: number } {
  if (!pairs.length) return { mae: null, rmse: null, n: 0 };
  const n = pairs.length;
  const mae = pairs.reduce((acc, [p, g]) => acc + Math.abs(p - g), 0) / n;
  const rmse = Math.sqrt(pairs.reduce((acc, [p, g]) => acc + (p - g) ** 2, 0) / n);
  return { mae: Number(mae.toFixed(4)), rmse: Number(rmse.toFixed(4)), n };
}
