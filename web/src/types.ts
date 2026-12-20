export type TerrainClass = 'normal' | 'uneven_surface' | 'pothole' | 'step';
export type CameraStatus = 'ok' | 'occluded' | 'disconnected';
export type ImuStatus = 'ok' | 'disconnected' | 'stale';
export type SafetyState = 'caution' | 'warning' | 'uncertain' | 'unavailable';
export type FusionStatus = 'valid' | 'uncertain' | 'unavailable';
export type Severity = 'info' | 'warning' | 'critical' | 'uncertain';
export type AudioCue = 'none' | 'double_beep' | 'rapid_beep' | 'fault_tone';

export interface AIDetectionPacket {
  schema_version: '1.0';
  timestamp_ms: number;
  frame_id: number;
  camera_status: CameraStatus;
  inference_latency_ms: number | null;
  data_source: 'live_camera' | 'replay' | 'simulation_placeholder';
  is_mock: boolean;
  detections: Array<{
    terrain_class: TerrainClass;
    confidence: number;
    bbox_norm: { x: number; y: number; w: number; h: number };
  }>;
}

export interface IoTImuPacket {
  schema_version: '1.0';
  timestamp_ms: number;
  device_id: string;
  imu_status: ImuStatus;
  calibrated: boolean;
  sample_rate_hz: number;
  accel_mps2: { x: number; y: number; z: number };
  gyro_radps: { x: number; y: number; z: number };
  pitch_rad: number | null;
  roll_rad: number | null;
  data_source: 'live_esp32' | 'replay' | 'simulation_placeholder';
  is_mock: boolean;
}

export interface FusionEstimatePacket {
  schema_version: '1.0';
  timestamp_ms: number;
  fusion_status: FusionStatus;
  safety_state: SafetyState;
  terrain_class: TerrainClass | 'unknown';
  baseline_a_distance_m: number | null;
  method_b_distance_m: number | null;
  ground_truth_distance_m: number | null;
  tilt_pitch_rad: number | null;
  calibration_applied: boolean;
  reason_code: string;
  sync_delta_ms: number | null;
  data_source: 'live_fusion' | 'replay' | 'simulation_placeholder';
  is_mock: boolean;
}

export interface AlertEventPacket {
  schema_version: '1.0';
  event_id: string;
  timestamp_ms: number;
  severity: Severity;
  safety_state: SafetyState;
  terrain_class: TerrainClass | 'unknown';
  distance_m: number | null;
  audio_cue: AudioCue;
  message: string;
  data_source: 'live_alert' | 'replay' | 'simulation_placeholder';
  is_mock: boolean;
}

export interface TelemetryBundle {
  ai: AIDetectionPacket;
  iot: IoTImuPacket;
  fusion: FusionEstimatePacket;
  alert: AlertEventPacket;
  active_faults: string[];
}

export interface SimConfig {
  running: boolean;
  terrainClass: TerrainClass;
  tiltDeg: number;
  targetDistanceM: number;
  cameraStatus: CameraStatus;
  imuStatus: ImuStatus;
  calibrated: boolean;
  activeFaults: string[];
}

export type TabId = 'live' | 'sensors' | 'alerts' | 'results' | 'status' | 'architecture';

export interface ExperimentRow {
  tilt_deg: number;
  ground_truth_m: number;
  baseline_a_m: number | null;
  method_b_m: number | null;
  terrain_class: string;
}
