import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Move3d, RotateCcw } from 'lucide-react';
import type { CameraStatus, ImuStatus, TerrainClass } from '../types';

interface CaneGeometry3DProps {
  tiltDeg: number;
  targetDistanceM: number;
  baselineAM: number | null;
  methodBM: number | null;
  terrainClass: TerrainClass;
  cameraStatus: CameraStatus;
  imuStatus: ImuStatus;
  calibrated: boolean;
  onChangeTiltDeg: (deg: number) => void;
  onChangeDistanceM: (dist: number) => void;
}

interface Vec3 {
  x: number; // forward distance along ground (m)
  y: number; // vertical height up (m)
  z: number; // lateral left/right (m)
}

function projectPoint(
  p: Vec3,
  yawRad: number,
  elevRad: number,
  cx: number,
  cy: number,
  scale: number
): { x: number; y: number; depth: number } {
  // Center world around (x=0.85, y=0.35, z=0)
  const wx = p.x - 0.85;
  const wy = p.y - 0.35;
  const wz = p.z;

  // Rotate around Y axis (yaw)
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);
  const rx = wx * cosY - wz * sinY;
  const rz = wx * sinY + wz * cosY;

  // Rotate around X axis (elevation)
  const cosE = Math.cos(elevRad);
  const sinE = Math.sin(elevRad);
  const ry = wy * cosE - rz * sinE;
  const rz2 = wy * sinE + rz * cosE;

  const camDist = 4.2;
  const persp = camDist / Math.max(1.2, camDist + rz2);
  return {
    x: cx + rx * scale * persp,
    y: cy - ry * scale * persp,
    depth: rz2,
  };
}

export function CaneGeometry3D({
  tiltDeg,
  targetDistanceM,
  baselineAM,
  methodBM,
  terrainClass,
  cameraStatus,
  imuStatus,
  calibrated,
  onChangeTiltDeg,
  onChangeDistanceM,
}: CaneGeometry3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [yawDeg, setYawDeg] = useState(-24);
  const [elevDeg, setElevDeg] = useState(20);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    setYawDeg((prev) => Math.max(-75, Math.min(75, prev + dx * 0.45)));
    setElevDeg((prev) => Math.max(8, Math.min(55, prev + dy * 0.35)));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 300;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clear dark technical slate background
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, width, height);

    const yawRad = (yawDeg * Math.PI) / 180;
    const elevRad = (elevDeg * Math.PI) / 180;
    const cx = width * 0.48;
    const cy = height * 0.56;
    const scale = Math.min(width, height) * 0.62;

    const proj = (p: Vec3) => projectPoint(p, yawRad, elevRad, cx, cy, scale);

    const drawLine = (a: Vec3, b: Vec3, color: string, lineWidth = 1.5, dash: number[] = []) => {
      const pa = proj(a);
      const pb = proj(b);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      ctx.restore();
    };

    const drawPoly = (pts: Vec3[], fill: string, stroke?: string, lw = 1) => {
      const p2 = pts.map(proj);
      ctx.save();
      ctx.beginPath();
      p2.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
      ctx.restore();
    };

    // 1. Ground plane grid (x: -0.2 .. 2.2m, z: -0.7 .. 0.7m)
    drawPoly(
      [
        { x: -0.2, y: 0, z: -0.7 },
        { x: 2.2, y: 0, z: -0.7 },
        { x: 2.2, y: 0, z: 0.7 },
        { x: -0.2, y: 0, z: 0.7 },
      ],
      'rgba(15, 23, 42, 0.9)',
      'rgba(51, 65, 85, 0.7)',
      1
    );

    for (let gx = 0; gx <= 2.01; gx += 0.25) {
      const isMajor = Math.abs(gx % 0.5) < 0.01;
      drawLine(
        { x: gx, y: 0, z: -0.7 },
        { x: gx, y: 0, z: 0.7 },
        isMajor ? 'rgba(71, 85, 105, 0.75)' : 'rgba(30, 41, 59, 0.55)',
        isMajor ? 1.2 : 0.8
      );
    }
    for (let gz = -0.6; gz <= 0.61; gz += 0.3) {
      drawLine(
        { x: -0.2, y: 0, z: gz },
        { x: 2.2, y: 0, z: gz },
        Math.abs(gz) < 0.01 ? 'rgba(56, 189, 248, 0.35)' : 'rgba(30, 41, 59, 0.55)',
        Math.abs(gz) < 0.01 ? 1.2 : 0.8
      );
    }

    // Distance axis labels (0.5m, 1.0m, 1.5m, 2.0m)
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#94a3b8';
    for (const d of [0.5, 1.0, 1.5, 2.0]) {
      const lp = proj({ x: d, y: 0, z: 0.76 });
      ctx.fillText(`${d.toFixed(1)}m`, lp.x - 14, lp.y + 4);
    }

    // 2. Obstacle at targetDistanceM (0.5 / 1.0 / 1.5m)
    const tx = targetDistanceM;
    if (terrainClass === 'pothole') {
      const ring: Vec3[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ring.push({ x: tx + Math.cos(a) * 0.14, y: 0.002, z: Math.sin(a) * 0.18 });
      }
      drawPoly(ring, 'rgba(244, 63, 94, 0.28)', '#fb7185', 2);
      const inner: Vec3[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        inner.push({ x: tx + Math.cos(a) * 0.08, y: -0.02, z: Math.sin(a) * 0.11 });
      }
      drawPoly(inner, 'rgba(15, 23, 42, 0.95)', 'rgba(251, 113, 133, 0.6)', 1);
    } else if (terrainClass === 'step') {
      const h = 0.16;
      const w = 0.24;
      const d = 0.36;
      // Front face
      drawPoly(
        [
          { x: tx - w / 2, y: 0, z: -d / 2 },
          { x: tx - w / 2, y: 0, z: d / 2 },
          { x: tx - w / 2, y: h, z: d / 2 },
          { x: tx - w / 2, y: h, z: -d / 2 },
        ],
        'rgba(244, 63, 94, 0.32)',
        '#fb7185',
        1.5
      );
      // Top face
      drawPoly(
        [
          { x: tx - w / 2, y: h, z: -d / 2 },
          { x: tx + w / 2, y: h, z: -d / 2 },
          { x: tx + w / 2, y: h, z: d / 2 },
          { x: tx - w / 2, y: h, z: d / 2 },
        ],
        'rgba(251, 113, 133, 0.45)',
        '#fda4af',
        1.5
      );
      // Side face
      drawPoly(
        [
          { x: tx - w / 2, y: 0, z: d / 2 },
          { x: tx + w / 2, y: 0, z: d / 2 },
          { x: tx + w / 2, y: h, z: d / 2 },
          { x: tx - w / 2, y: h, z: d / 2 },
        ],
        'rgba(225, 29, 72, 0.25)',
        '#fb7185',
        1.2
      );
    } else if (terrainClass === 'uneven_surface') {
      drawPoly(
        [
          { x: tx - 0.16, y: 0.01, z: -0.22 },
          { x: tx + 0.02, y: 0.04, z: -0.18 },
          { x: tx + 0.18, y: 0.01, z: 0.0 },
          { x: tx + 0.12, y: 0.04, z: 0.22 },
          { x: tx - 0.14, y: 0.02, z: 0.18 },
        ],
        'rgba(245, 158, 11, 0.28)',
        '#fbbf24',
        1.6
      );
    } else {
      drawPoly(
        [
          { x: tx - 0.1, y: 0.002, z: -0.1 },
          { x: tx + 0.1, y: 0.002, z: -0.1 },
          { x: tx + 0.1, y: 0.002, z: 0.1 },
          { x: tx - 0.1, y: 0.002, z: 0.1 },
        ],
        'rgba(16, 185, 129, 0.2)',
        '#34d399',
        1.5
      );
    }

    // Ground truth label
    const gtP = proj({ x: tx, y: 0.02, z: -0.26 });
    ctx.fillStyle = '#34d399';
    ctx.fillText(`Target (${terrainClass}) · ${tx.toFixed(1)}m`, gtP.x - 36, gtP.y - 8);

    // 3. Walking cane pivoted at ground origin (0, 0, 0), tilted by pitch (tiltDeg)
    const pitchRad = (tiltDeg * Math.PI) / 180;
    const caneLen = 1.15;
    const camHeightOnCane = 1.0;
    const imuHeightOnCane = 0.72;

    const caneBase: Vec3 = { x: 0, y: 0, z: 0 };
    const caneTop: Vec3 = {
      x: Math.sin(pitchRad) * caneLen,
      y: Math.cos(pitchRad) * caneLen,
      z: 0,
    };
    const camPos: Vec3 = {
      x: Math.sin(pitchRad) * camHeightOnCane,
      y: Math.cos(pitchRad) * camHeightOnCane,
      z: 0,
    };
    const imuPos: Vec3 = {
      x: Math.sin(pitchRad) * imuHeightOnCane,
      y: Math.cos(pitchRad) * imuHeightOnCane,
      z: 0,
    };

    // Vertical nominal reference line (0 deg)
    drawLine({ x: 0, y: 0, z: 0 }, { x: 0, y: 1.18, z: 0 }, 'rgba(148, 163, 184, 0.35)', 1, [4, 4]);

    // Cane shaft + handle
    drawLine(caneBase, caneTop, '#cbd5e1', 4.5);
    drawLine(
      caneTop,
      { x: caneTop.x - Math.cos(pitchRad) * 0.14, y: caneTop.y + Math.sin(pitchRad) * 0.08, z: 0 },
      '#94a3b8',
      5.5
    );

    // Cane tip dot
    const baseProj = proj(caneBase);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(baseProj.x, baseProj.y, 4, 0, Math.PI * 2);
    ctx.fill();

    // IMU sensor box (ESP32 + MPU6050)
    const imuProj = proj(imuPos);
    ctx.fillStyle = imuStatus === 'ok' && calibrated ? '#10b981' : '#f59e0b';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 1.5;
    ctx.fillRect(imuProj.x - 8, imuProj.y - 6, 16, 12);
    ctx.strokeRect(imuProj.x - 8, imuProj.y - 6, 16, 12);
    ctx.fillStyle = imuStatus === 'ok' && calibrated ? '#6ee7b7' : '#fcd34d';
    ctx.fillText('IMU', imuProj.x - 36, imuProj.y + 4);

    // RGB Camera module
    const camProj = proj(camPos);
    ctx.fillStyle = cameraStatus === 'ok' ? '#38bdf8' : '#f43f5e';
    ctx.beginPath();
    ctx.arc(camProj.x, camProj.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#020617';
    ctx.stroke();
    ctx.fillStyle = cameraStatus === 'ok' ? '#7dd3fc' : '#fda4af';
    ctx.fillText('RGB Cam', camProj.x - 62, camProj.y - 6);

    // 4. Projected rays on ground plane (Baseline A vs Method B)
    if (cameraStatus === 'ok') {
      if (baselineAM !== null) {
        const clampedA = Math.max(0.2, Math.min(2.15, baselineAM));
        const hitA: Vec3 = { x: clampedA, y: 0.004, z: 0.04 };
        drawLine(camPos, hitA, '#fb7185', 2, [6, 5]);
        const pA = proj(hitA);
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(pA.x, pA.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fda4af';
        ctx.fillText(`Baseline A: ${baselineAM.toFixed(2)}m`, pA.x + 8, pA.y + 14);
      }

      if (methodBM !== null && imuStatus === 'ok' && calibrated) {
        const clampedB = Math.max(0.2, Math.min(2.15, methodBM));
        const hitB: Vec3 = { x: clampedB, y: 0.006, z: -0.04 };
        // Subtle FOV cone around Method B ray
        drawPoly(
          [
            camPos,
            { x: clampedB, y: 0.002, z: -0.18 },
            { x: clampedB, y: 0.002, z: 0.14 },
          ],
          'rgba(56, 189, 248, 0.11)'
        );
        drawLine(camPos, hitB, '#38bdf8', 2.5);
        const pB = proj(hitB);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(pB.x, pB.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#7dd3fc';
        ctx.fillText(`Method B (IMU): ${methodBM.toFixed(2)}m`, pB.x + 8, pB.y - 8);
      }
    } else {
      ctx.fillStyle = '#fbbf24';
      ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(`CAMERA ${cameraStatus.toUpperCase()} — RAY PROJECTION UNAVAILABLE`, 20, height - 18);
    }

    // 5. Explicit corner badges on canvas
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = 'rgba(251, 191, 36, 0.95)';
    ctx.fillText('DEMO / PLACEHOLDER SIMULATION', 14, 22);
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      `pitch: ${tiltDeg > 0 ? `+${tiltDeg}°` : `${tiltDeg}°`} · target: ${targetDistanceM.toFixed(1)}m · drag to orbit`,
      14,
      38
    );
  }, [tiltDeg, targetDistanceM, baselineAM, methodBM, terrainClass, cameraStatus, imuStatus, calibrated, yawDeg, elevDeg]);

  return (
    <div className="glass-panel rounded-2xl border border-cyan-500/30 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Move3d className="h-4 w-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">
            Mô phỏng hình học 3D tối giản (Gậy · IMU · RGB Camera · Tia chiếu)
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-amber-500/40 bg-amber-950/40 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
            DEMO / PLACEHOLDER SIMULATION
          </span>
          <button
            onClick={() => {
              setYawDeg(-24);
              setElevDeg(20);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
            title="Đặt lại góc nhìn 3D"
          >
            <RotateCcw className="h-3 w-3" />
            Reset góc nhìn
          </button>
        </div>
      </div>

      {/* Interactive 3D Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="h-72 w-full cursor-grab rounded-xl border border-slate-800 active:cursor-grabbing"
      />

      {/* Synchronized Pitch Slider (-20° to +20°) & Quick Distance Selector */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/75 p-3 md:grid-cols-3 md:items-center">
        <div className="md:col-span-2">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">
              Kéo góc nghiêng Pitch để quan sát độ lệch tia Baseline A vs Method B
            </span>
            <span className="font-mono font-bold text-cyan-300">
              {tiltDeg > 0 ? `+${tiltDeg}°` : `${tiltDeg}°`}
            </span>
          </div>
          <input
            type="range"
            min={-20}
            max={20}
            step={1}
            value={tiltDeg}
            onChange={(e) => onChangeTiltDeg(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />
          <div className="mt-0.5 flex justify-between font-mono text-[10px] text-slate-500">
            <span>-20°</span>
            <span>-10°</span>
            <span>0°</span>
            <span>+10°</span>
            <span>+20°</span>
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-slate-400">Cự ly vật cản (m)</div>
          <div className="grid grid-cols-3 gap-1.5">
            {[0.5, 1.0, 1.5].map((d) => (
              <button
                key={d}
                onClick={() => onChangeDistanceM(d)}
                className={`rounded-lg border py-1.5 font-mono text-xs font-semibold transition ${
                  Math.abs(targetDistanceM - d) < 0.05
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {d.toFixed(1)}m
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-rose-400" />
          Baseline A (góc cố định — lệch khi nghiêng)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-sky-400" />
          Method B (Camera + IMU bù góc pitch)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          Vật cản thực tế ({terrainClass})
        </span>
      </div>
    </div>
  );
}
