export function RadialGauge({
  label,
  sublabel,
  percent,
  color,
}: {
  label: string;
  sublabel: string;
  percent: number;
  color: string;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percent));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="gauge-item">
      <svg width="88" height="88" viewBox="0 0 88 88">
        <circle cx="44" cy="44" r={radius} stroke="var(--border-color)" strokeWidth="8" fill="none" />
        <circle
          cx="44"
          cy="44"
          r={radius}
          stroke={color}
          strokeWidth="8"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 44 44)"
          style={{ transition: 'stroke-dashoffset 0.4s ease' }}
        />
        <text x="44" y="48" textAnchor="middle" fontSize="14" fontWeight="bold" fill="var(--text-primary)">
          {Math.round(clamped)}%
        </text>
      </svg>
      <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{label}</div>
      <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>{sublabel}</div>
    </div>
  );
}
