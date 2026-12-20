interface SparklineProps {
  values: number[];
  color?: string;
  label: string;
  unit: string;
}

export function Sparkline({ values, color = '#38bdf8', label, unit }: SparklineProps) {
  const width = 260;
  const height = 64;
  const latest = values.length ? values[values.length - 1] : null;
  const min = values.length ? Math.min(...values) - 0.1 : -1;
  const max = values.length ? Math.max(...values) + 0.1 : 1;
  const span = max - min || 1;

  const points = values
    .map((v, i) => {
      const x = values.length === 1 ? width : (i / (values.length - 1)) * width;
      const y = height - ((v - min) / span) * (height - 10) - 5;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-xs font-medium text-slate-400">{label}</span>
        <span className="font-mono text-sm font-semibold text-slate-100">
          {latest !== null ? `${latest.toFixed(3)} ${unit}` : '—'}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-16 w-full overflow-visible">
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="#1e293b" strokeDasharray="4 4" />
        {values.length > 1 && (
          <polyline
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points}
          />
        )}
      </svg>
    </div>
  );
}
