import { useEffect, useState } from 'react';

interface ThreadStackSummary {
    threadName: string;
    state: string;
    stackDepth: number;
    waitingOnLock: string | null;
    topStackFrames: string[];
}

interface PodJvmSnapshot {
    podName: string;
    capturedAt: string;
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
    systemLoadAverage: number;
    notableThreads: ThreadStackSummary[];
}

interface JvmDiagnosticReport {
    overallStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL' | string;
    executiveSummary: string;
    heapAndGcAnalysis: string;
    threadAndStackAnalysis: string;
    detectedBottlenecks: string[];
    tuningRecommendations: string[];
}

export function JvmDiagnosticsView({ token, apiBase }: { token: string; apiBase: string }) {
    const [pods, setPods] = useState<PodJvmSnapshot[]>([]);
    const [loadingPods, setLoadingPods] = useState(false);
    const [report, setReport] = useState<JvmDiagnosticReport | null>(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [expandedPod, setExpandedPod] = useState<string | null>(null);

    const fetchPodTelemetry = async () => {
        setLoadingPods(true);
        try {
            const res = await fetch(`${apiBase}/ops/pods/jvm`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
                setPods(await res.json());
            }
        } finally {
            setLoadingPods(false);
        }
    };

    useEffect(() => {
        fetchPodTelemetry();
    }, [token]);

    const runAiJvmAnalysis = async () => {
        setAnalyzing(true);
        setReport(null);
        try {
            const res = await fetch(`${apiBase}/ops/pods/jvm/analyze`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) {
                setReport(await res.json());
            }
        } finally {
            setAnalyzing(false);
        }
    };

    const getHeapColor = (pct: number) => {
        if (pct >= 80) return '#ef4444';
        if (pct >= 65) return '#f59e0b';
        return '#10b981';
    };

    const getStatusStyle = (status: string) => {
        if (status === 'CRITICAL') return { background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' };
        if (status === 'WARNING') return { background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' };
        return { background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' };
    };

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
                <div>
                    <h2>🩺 Kubernetes Pods &amp; JVM Diagnostics</h2>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        Live Heap, Metaspace, Thread Stack &amp; GC telemetry aggregated across backend pods
                    </p>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                    <button className="btn" onClick={fetchPodTelemetry} disabled={loadingPods}>
                        {loadingPods ? 'Refreshing...' : '↻ Refresh Metrics'}
                    </button>
                    <button className="btn btn-primary" onClick={runAiJvmAnalysis} disabled={analyzing || pods.length === 0}>
                        {analyzing ? '🧠 Analyzing JVMs...' : '🔍 Diagnose Bottlenecks with AI'}
                    </button>
                </div>
            </div>

            {/* AI Diagnostic Report Card */}
            {report && (
                <div className="pod-card" style={{ marginBottom: 24, borderColor: 'var(--accent)' }}>
                    <div className="status-banner" style={getStatusStyle(report.overallStatus)}>
                        AI SRE Verdict: {report.overallStatus} — {report.executiveSummary}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 14 }}>
                        <div style={{ background: 'var(--bg-column)', padding: 12, borderRadius: 8 }}>
                            <strong>🧠 Heap &amp; GC Analysis</strong>
                            <p style={{ fontSize: '0.85rem', marginTop: 6, color: 'var(--text-secondary)' }}>{report.heapAndGcAnalysis}</p>
                        </div>
                        <div style={{ background: 'var(--bg-column)', padding: 12, borderRadius: 8 }}>
                            <strong>🧵 Thread &amp; Stack Analysis</strong>
                            <p style={{ fontSize: '0.85rem', marginTop: 6, color: 'var(--text-secondary)' }}>{report.threadAndStackAnalysis}</p>
                        </div>
                    </div>

                    {report.detectedBottlenecks?.length > 0 && (
                        <div style={{ marginBottom: 10 }}>
                            <strong style={{ fontSize: '0.85rem', color: '#f59e0b' }}>⚠️ Potential Bottlenecks:</strong>
                            <ul style={{ paddingLeft: 20, fontSize: '0.84rem', marginTop: 4 }}>
                                {report.detectedBottlenecks.map((b, i) => <li key={i}>{b}</li>)}
                            </ul>
                        </div>
                    )}

                    {report.tuningRecommendations?.length > 0 && (
                        <div>
                            <strong style={{ fontSize: '0.85rem', color: '#10b981' }}>💡 Tuning Recommendations:</strong>
                            <ul style={{ paddingLeft: 20, fontSize: '0.84rem', marginTop: 4 }}>
                                {report.tuningRecommendations.map((r, i) => <li key={i}>{r}</li>)}
                            </ul>
                        </div>
                    )}
                </div>
            )}

            {/* Per-Pod JVM Cards */}
            <div className="pod-grid">
                {pods.map((pod) => (
                    <div key={pod.podName} className="pod-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                            <strong style={{ fontFamily: 'monospace', fontSize: '0.95rem' }}>📦 {pod.podName}</strong>
                            <span className="count-badge">
                {pod.deadlockedThreadCount > 0 ? `🚨 ${pod.deadlockedThreadCount} Deadlocks` : '✓ 0 Deadlocks'}
              </span>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                            <span>Heap Memory</span>
                            <strong>{pod.heapUsedMb} MB / {pod.heapMaxMb} MB ({pod.heapUsagePercent}%)</strong>
                        </div>
                        <div className="progress-track">
                            <div
                                className="progress-fill"
                                style={{ width: `${Math.min(100, pod.heapUsagePercent)}%`, background: getHeapColor(pod.heapUsagePercent) }}
                            />
                        </div>

                        <div className="metric-row">
                            <span style={{ color: 'var(--text-secondary)' }}>Non-Heap (Metaspace)</span>
                            <strong>{pod.nonHeapUsedMb} MB</strong>
                        </div>
                        <div className="metric-row">
                            <span style={{ color: 'var(--text-secondary)' }}>Thread Stack Config (-Xss)</span>
                            <strong>{pod.configuredStackSize}</strong>
                        </div>
                        <div className="metric-row">
                            <span style={{ color: 'var(--text-secondary)' }}>Max Observed Stack Depth</span>
                            <strong>{pod.maxObservedStackDepth} frames</strong>
                        </div>
                        <div className="metric-row">
                            <span style={{ color: 'var(--text-secondary)' }}>Live / Peak Threads</span>
                            <strong>{pod.liveThreadCount} / {pod.peakThreadCount}</strong>
                        </div>
                        <div className="metric-row">
                            <span style={{ color: 'var(--text-secondary)' }}>GC Collections / Pause Time</span>
                            <strong>{pod.gcCollectionCount} ({pod.gcTimeMs} ms)</strong>
                        </div>

                        <div className="pill-list">
                            {Object.entries(pod.threadStates || {}).map(([state, count]) => (
                                <span key={state} className="state-pill">
                  {state}: <strong>{count}</strong>
                </span>
                            ))}
                        </div>

                        <button
                            className="btn btn-sm"
                            style={{ marginTop: 14, width: '100%' }}
                            onClick={() => setExpandedPod(expandedPod === pod.podName ? null : pod.podName)}
                        >
                            {expandedPod === pod.podName ? '▲ Hide Thread Stacks' : `▼ Inspect Thread Stacks (${pod.notableThreads?.length || 0})`}
                        </button>

                        {expandedPod === pod.podName && (
                            <div style={{ marginTop: 12, maxHeight: 220, overflowY: 'auto', fontSize: '0.78rem', background: 'var(--terminal-bg)', color: 'var(--terminal-text)', padding: 10, borderRadius: 8 }}>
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
                ))}
            </div>
        </div>
    );
}
