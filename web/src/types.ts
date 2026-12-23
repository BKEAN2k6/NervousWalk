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
  ai_live_active?: boolean;
  ai_device_label?: string | null;
}

export type AIBackendMode = 'auto' | 'yolo_pt' | 'yolo_onnx' | 'yolo_onnx_edge';

export interface AIStatusResponse {
  runtime_available: boolean;
  running: boolean;
  mode: string;
  active_backend: string | null;
  model_name: string | null;
  device_label: string | null;
  source: string | null;
  conf: number;
  models_available: Record<string, boolean>;
  replay_sample_count: number;
  error: string | null;
}

export interface AIInferImageResponse {
  ai: AIDetectionPacket;
  primary_terrain_class: TerrainClass;
  estimated_distance_m: number | null;
  safety_state: SafetyState;
  message: string;
  annotated_image_b64: string;
}

export interface AIModelClassMetric {
  ap50: number;
  precision: number;
  recall: number;
  f1: number;
  fnr: number;
  gt_count: number;
}

export interface AIModelBenchmarkRow {
  label: string;
  model_file: string;
  model_size_mib: number;
  device: string;
  imgsz: number;
  map50: number;
  precision_macro: number;
  recall_macro: number;
  f1_macro: number;
  overall_fnr: number;
  per_class: Record<string, AIModelClassMetric>;
  real_far_clean_negatives: {
    num_clean_images: number;
    clean_images_with_fp: number;
    total_fp_boxes_on_clean: number;
    fp_per_clean_image: number;
    clean_image_fa_rate_pct: number;
    far_per_min_15fps: number;
    far_per_min_30fps: number;
  };
  latency_ms: {
    mean: number;
    p50: number;
    p95: number;
    p99: number;
    fps_p50: number;
  };
}

export interface AIMetricsSummary {
  schema_version: string;
  provenance_tag: string;
  data_source: string;
  synthetic_demo: boolean;
  note: string;
  dataset: {
    name: string;
    total_images: number;
    total_positive_images: number;
    total_background_only_images: number;
    total_boxes: number;
    sources: string[];
  };
  eval_settings: {
    iou_threshold: number;
    operating_conf_threshold: number;
    num_test_images: number;
    num_hazard_images: number;
    num_background_only_images: number;
    total_gt_boxes: number;
    far_note: string;
  };
  models: AIModelBenchmarkRow[];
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

export type TabId = 'overview' | 'live' | 'sensors' | 'alerts' | 'results' | 'status' | 'architecture';

export interface ExperimentRow {
  tilt_deg: number;
  ground_truth_m: number;
  baseline_a_m: number | null;
  method_b_m: number | null;
  terrain_class: string;
}
