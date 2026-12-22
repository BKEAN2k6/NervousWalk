import { useEffect, useState, type ChangeEvent } from 'react';
import { BarChart3, Download, FileSpreadsheet, RotateCcw, Upload } from 'lucide-react';
import { API_BASE } from '../lib/config';
import { calcMaeRmse, parseExperimentCsv } from '../lib/simulator';
import type { AIMetricsSummary, ExperimentRow } from '../types';

const TILTS = [-20, -10, 0, 10, 20];
const DISTANCES = [0.5, 1.0, 1.5];

const CSV_TEMPLATE = [
  'tilt_deg,ground_truth_m,baseline_a_m,method_b_m,terrain_class,notes',
  ...DISTANCES.flatMap((d) =>
    TILTS.map((t) => `${t},${d.toFixed(1)},,,pothole,awaiting_real_measurement`)
  ),
].join('\n');

interface ExperimentResultsViewProps {
  wsConnected?: boolean;
}

export function ExperimentResultsView({ wsConnected = false }: ExperimentResultsViewProps) {
  const [rows, setRows] = useState<ExperimentRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncSource, setSyncSource] = useState<'local' | 'backend'>('local');
  const [aiMetrics, setAiMetrics] = useState<AIMetricsSummary | null>(null);
  const [aiMetricsError, setAiMetricsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadAiMetrics = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/ai/metrics`);
        if (!res.ok) {
          if (!cancelled) setAiMetricsError('Không thể tải /api/ai/metrics từ backend.');
          return;
        }
        const data = (await res.json()) as AIMetricsSummary;
        if (!cancelled) {
          setAiMetrics(data);
          setAiMetricsError(null);
        }
      } catch {
        if (!cancelled) {
          setAiMetrics(null);
          setAiMetricsError('Backend FastAPI đang offline — hãy chạy .\\start_demo.ps1 để xem bảng đánh giá YOLO11n V2 thật.');
        }
      }
    };
    void loadAiMetrics();
    return () => {
      cancelled = true;
    };
  }, [wsConnected]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseExperimentCsv(text);
      if (!parsed.length) {
        setError('Không tìm thấy dòng hợp lệ (cần cột: tilt_deg, ground_truth_m, baseline_a_m, method_b_m).');
        setRows([]);
        return;
      }
      if (wsConnected) {
        try {
          const res = await fetch(`${API_BASE}/api/experiment/upload`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename: file.name, csv_text: text }),
          });
          setSyncSource(res.ok ? 'backend' : 'local');
        } catch {
          setSyncSource('local');
        }
      } else {
        setSyncSource('local');
      }
      setRows(parsed);
      setFileName(file.name);
      setError(null);
    } catch {
      setError('Không thể đọc file CSV.');
    }
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nervouswalk_experiment_matrix_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setRows([]);
    setFileName(null);
    setError(null);
    setSyncSource('local');
    if (wsConnected) {
      void fetch(`${API_BASE}/api/experiment/reset`, { method: 'POST' }).catch(() => undefined);
    }
  };

  const pairsA: Array<[number, number]> = rows
    .filter((r) => r.baseline_a_m !== null)
    .map((r) => [r.baseline_a_m as number, r.ground_truth_m]);
  const pairsB: Array<[number, number]> = rows
    .filter((r) => r.method_b_m !== null)
    .map((r) => [r.method_b_m as number, r.ground_truth_m]);
  const statsA = calcMaeRmse(pairsA);
  const statsB = calcMaeRmse(pairsB);

  return (
    <div className="space-y-6">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/90 p-5">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Experiment Results — Ma trận đánh giá 5 góc × 3 cự ly
          </h2>
          <p className="text-sm text-slate-400">
            So sánh Baseline A (Camera Only, góc cố định) vs Method B (Camera + IMU bù hình học).{' '}
            <strong className="text-amber-300">Tuyệt đối không hard-code số liệu thực nghiệm giả.</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            Tải CSV mẫu (5×3)
          </button>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/25">
            <Upload className="h-3.5 w-3.5" />
            <span>Import CSV thực nghiệm</span>
            <input type="file" accept=".csv" onChange={handleUpload} className="hidden" />
          </label>
          {rows.length > 0 && (
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset ({syncSource === 'backend' ? 'FastAPI' : 'Local'})
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="glass-panel rounded-2xl border border-slate-800/90 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Baseline A · Camera Only (fixed angle)
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 font-mono">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] text-slate-400">MAE (m)</div>
              <div className="mt-1 text-xl font-bold text-slate-100">
                {statsA.mae !== null ? statsA.mae.toFixed(4) : 'Awaiting Data'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] text-slate-400">RMSE (m)</div>
              <div className="mt-1 text-xl font-bold text-slate-100">
                {statsA.rmse !== null ? statsA.rmse.toFixed(4) : 'Awaiting Data'}
              </div>
            </div>
          </div>
          <div className="mt-2.5 text-xs text-slate-500">Số mẫu hợp lệ: {statsA.n}</div>
        </div>

        <div className="glass-panel rounded-2xl border border-cyan-500/30 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
            Method B · Camera + IMU Compensation
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 font-mono">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] text-slate-400">MAE (m)</div>
              <div className="mt-1 text-xl font-bold text-cyan-200">
                {statsB.mae !== null ? statsB.mae.toFixed(4) : 'Awaiting Data'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] text-slate-400">RMSE (m)</div>
              <div className="mt-1 text-xl font-bold text-cyan-200">
                {statsB.rmse !== null ? statsB.rmse.toFixed(4) : 'Awaiting Data'}
              </div>
            </div>
          </div>
          <div className="mt-2.5 text-xs text-slate-500">Số mẫu hợp lệ: {statsB.n}</div>
        </div>
      </div>

      <div className="glass-panel overflow-x-auto rounded-2xl border border-slate-800/90 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
            <FileSpreadsheet className="h-4 w-4 text-cyan-400" />
            {fileName
              ? `Đã nạp file thực nghiệm: ${fileName}`
              : 'Ma trận trống — chờ dữ liệu đo thật (fusion/samples/experiment_matrix_template.csv)'}
          </span>
          <span className="font-mono">Đơn vị sai số: m | Góc hiển thị: °</span>
        </div>
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="px-3 py-2.5">Cự ly \ Góc nghiêng</th>
              {TILTS.map((t) => (
                <th key={t} className="px-3 py-2.5 font-mono">
                  {t > 0 ? `+${t}°` : `${t}°`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DISTANCES.map((d) => (
              <tr key={d} className="border-b border-slate-800/60 hover:bg-slate-900/40">
                <td className="px-3 py-3 font-mono font-semibold text-slate-200">{d.toFixed(1)} m</td>
                {TILTS.map((t) => {
                  const cellRows = rows.filter(
                    (r) => Math.abs(r.ground_truth_m - d) < 0.05 && Math.abs(r.tilt_deg - t) < 1
                  );
                  const a = calcMaeRmse(
                    cellRows
                      .filter((r) => r.baseline_a_m !== null)
                      .map((r) => [r.baseline_a_m as number, r.ground_truth_m])
                  );
                  const b = calcMaeRmse(
                    cellRows
                      .filter((r) => r.method_b_m !== null)
                      .map((r) => [r.method_b_m as number, r.ground_truth_m])
                  );
                  return (
                    <td key={`${d}-${t}`} className="px-3 py-3 font-mono text-slate-300">
                      {a.n === 0 && b.n === 0 ? (
                        <span className="text-slate-600">— (chưa có mẫu)</span>
                      ) : (
                        <div className="space-y-0.5">
                          <div>A: {a.mae !== null ? `${a.mae} m` : '—'}</div>
                          <div className="text-cyan-300">B: {b.mae !== null ? `${b.mae} m` : '—'}</div>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Offline AI Holdout Benchmark Card (strictly separated from 5x3 IMU Lab Matrix) */}
      <div className="glass-panel space-y-4 rounded-2xl border border-emerald-500/30 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="inline-flex items-center gap-2 text-base font-semibold text-white">
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              AI Model Offline Evaluation (Real Holdout Test — <code>real_terrain_v2</code>, 600 imgs)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Đánh giá mô hình RGB object detection độc lập trên tập holdout test công khai (540 ảnh có hazard + 60 ảnh nền sạch đo FAR thật).
              Không phải dữ liệu đo khoảng cách 5×3 Camera+IMU trong phòng lab.
            </p>
          </div>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-950/45 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-200">
            REAL AI BENCHMARK · NOT 5×3 IMU LAB DATA
          </span>
        </div>

        {aiMetrics && aiMetrics.models && aiMetrics.models.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="px-2.5 py-2">Model</th>
                    <th className="px-2.5 py-2 text-right">Size (MiB)</th>
                    <th className="px-2.5 py-2 text-right">mAP@50</th>
                    <th className="px-2.5 py-2 text-right">pothole</th>
                    <th className="px-2.5 py-2 text-right">step_curb</th>
                    <th className="px-2.5 py-2 text-right">rough</th>
                    <th className="px-2.5 py-2 text-right">obstacle</th>
                    <th className="px-2.5 py-2 text-right">F1 macro</th>
                    <th className="px-2.5 py-2 text-right">FAR (60 clean)</th>
                    <th className="px-2.5 py-2 text-right">P50 / P95 (ms)</th>
                  </tr>
                </thead>
                <tbody>
                  {aiMetrics.models.map((m) => (
                    <tr key={m.label} className="border-b border-slate-800/60 font-mono hover:bg-slate-900/40">
                      <td className="px-2.5 py-2.5 font-sans font-semibold text-slate-100">{m.label}</td>
                      <td className="px-2.5 py-2.5 text-right text-slate-300">{m.model_size_mib.toFixed(2)}</td>
                      <td className="px-2.5 py-2.5 text-right font-bold text-emerald-300">{m.map50.toFixed(4)}</td>
                      <td className="px-2.5 py-2.5 text-right text-slate-200">
                        {m.per_class?.pothole ? m.per_class.pothole.ap50.toFixed(4) : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-200">
                        {m.per_class?.step_curb ? m.per_class.step_curb.ap50.toFixed(4) : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-200">
                        {m.per_class?.rough_surface ? m.per_class.rough_surface.ap50.toFixed(4) : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-200">
                        {m.per_class?.obstacle ? m.per_class.obstacle.ap50.toFixed(4) : '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-cyan-200">{m.f1_macro.toFixed(4)}</td>
                      <td className="px-2.5 py-2.5 text-right text-amber-200">
                        {m.real_far_clean_negatives.clean_image_fa_rate_pct.toFixed(1)}% ({m.real_far_clean_negatives.fp_per_clean_image.toFixed(2)}/img)
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-300">
                        {m.latency_ms.p50.toFixed(1)} / {m.latency_ms.p95.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Nguồn: <code className="text-slate-300">GET /api/ai/metrics</code> ({aiMetrics.data_source}) · IoU={aiMetrics.eval_settings.iou_threshold}, conf_op={aiMetrics.eval_settings.operating_conf_threshold}
              </span>
              <span>
                FAR đo pre-tracker trên {aiMetrics.eval_settings.num_background_only_images} ảnh nền sạch · Độ trễ đo trên laptop POC
              </span>
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs text-slate-400">
            {aiMetricsError || 'Đang tải kết quả đánh giá AI offline từ /api/ai/metrics...'}
          </div>
        )}
      </div>
    </div>
  );
}
