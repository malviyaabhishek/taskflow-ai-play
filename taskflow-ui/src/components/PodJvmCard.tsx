import { useState } from 'react';
import { RadialGauge } from './RadialGauge';

export interface ThreadStackSummary {
  threadName: string;
  state: string;
  stackDepth: number;
  waitingOnLock: string | null;
  topStackFrames: string[];
}

export interface PodJvmSnapshot {
  podName: string;
  heapUsedMb: number;
  heapMaxMb: number;
  heapUsagePercent: number;
  nonHeapUsedMb: number;
  configuredStackSize: string;
  maxObservedStackDepth: number;
  liveThreadCount: number;
  peakThreadCount: number;
  deadlockedThreadCount: number;
  threadStates: Record<string, number>;
  gcCollectionCount: number;
  gcTimeMs: number;
  notableThreads: ThreadStackSummary[];
}

const STATE_COLORS: Record<string, string> = {
  RUNNABLE: '#10b981',
  WAITING: '#38bdf8',
  TIMED_WAITING: '#8b5cf6',
  BLOCKED: '#ef4444',
};

export function PodJvmCard({ pod }: { pod: PodJvmSnapshot }) {
  const [expanded, setExpanded] = useState(false);

  const getGaugeColor = (pct: number) => (pct >= 80 ? '#ef4444' : pct >= 60 ? '#f59e0b' : '#10b981');
  const metaspacePct = Math.min(100, Math.round((pod.nonHeapUsedMb / 256) * 100));
  const stackDepthPct = Math.min(100, Math.round((pod.maxObservedStackDepth / 150) * 100));

  return (
    <div className="pod-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <strong style={{ fontFamily: 'monospace', fontSize: '0.95rem' }}>📦 {pod.podName}</strong>
        <span className="count-badge">
          {pod.deadlockedThreadCount > 0 ? `🚨 ${pod.deadlockedThreadCount} Deadlocks` : '✓ Healthy'}
        </span>
      </div>

      <div className="gauge-row">
        <RadialGauge
          label="Heap Memory"
          sublabel={`${pod.heapUsedMb}/${pod.heapMaxMb} MB`}
          percent={pod.heapUsagePercent}
          color={getGaugeColor(pod.heapUsagePercent)}
        />
        <RadialGauge
          label="Metaspace"
          sublabel={`${pod.nonHeapUsedMb} MB`}
          percent={metaspacePct}
          color="#38bdf8"
        />
        <RadialGauge
          label="Max Stack"
          sublabel={`${pod.maxObservedStackDepth} frames`}
          percent={stackDepthPct}
          color="#8b5cf6"
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
        <span>Threads ({pod.liveThreadCount} live / {pod.peakThreadCount} peak)</span>
        <span style={{ fontFamily: 'monospace' }}>GC: {pod.gcCollectionCount} ({pod.gcTimeMs}ms)</span>
      </div>

      <div className="stacked-bar">
        {Object.entries(pod.threadStates || {}).map(([state, count]) => {
          const widthPct = (count / Math.max(1, pod.liveThreadCount)) * 100;
          return (
            <div
              key={state}
              title={`${state}: ${count}`}
              style={{ width: `${widthPct}%`, background: STATE_COLORS[state] || '#64748b' }}
            />
          );
        })}
      </div>

      <div className="pill-list">
        {Object.entries(pod.threadStates || {}).map(([state, count]) => (
          <span key={state} className="state-pill">
            <span style={{ color: STATE_COLORS[state] || '#94a3b8' }}>●</span> {state}: <strong>{count}</strong>
          </span>
        ))}
      </div>

      <button
        className="btn btn-sm"
        style={{ marginTop: 14, width: '100%' }}
        onClick={() => setExpanded((prev) => !prev)}
      >
        {expanded ? '▲ Hide Thread Stacks' : `▼ Inspect Thread Stacks (${pod.notableThreads?.length || 0})`}
      </button>

      {expanded && (
        <div
          style={{
            marginTop: 12,
            maxHeight: 220,
            overflowY: 'auto',
            fontSize: '0.78rem',
            background: 'var(--terminal-bg)',
            color: 'var(--terminal-text)',
            padding: 10,
            borderRadius: 8,
          }}
        >
          {pod.notableThreads?.map((t, idx) => (
            <div key={idx} style={{ marginBottom: 10, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: 6 }}>
              <div><strong>{t.threadName}</strong> [{t.state}] (depth: {t.stackDepth})</div>
              {t.waitingOnLock && <div style={{ color: '#f59e0b' }}>Waiting on: {t.waitingOnLock}</div>}
              <pre style={{ marginTop: 4, fontSize: '0.72rem', opacity: 0.9 }}>
                {t.topStackFrames.join('\n')}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
