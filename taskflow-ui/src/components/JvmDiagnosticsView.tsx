import { useEffect, useState } from 'react';
import { KafkaClusterPanel, type KafkaClusterSnapshot } from './KafkaClusterPanel';
import { PodJvmCard, type PodJvmSnapshot } from './PodJvmCard';

interface JvmDiagnosticReport {
    overallStatus: string;
    executiveSummary: string;
    heapAndGcAnalysis: string;
    threadAndStackAnalysis: string;
    detectedBottlenecks: string[];
    tuningRecommendations: string[];
}

export function JvmDiagnosticsView({ token, apiBase }: { token: string; apiBase: string }) {
    const [pods, setPods] = useState<PodJvmSnapshot[]>([]);
    const [kafka, setKafka] = useState<KafkaClusterSnapshot | null>(null);
    const [loading, setLoading] = useState(false);
    const [report, setReport] = useState<JvmDiagnosticReport | null>(null);
    const [analyzing, setAnalyzing] = useState(false);

    const fetchAllTelemetry = async () => {
        setLoading(true);
        try {
            const [podRes, kafkaRes] = await Promise.all([
                fetch(`${apiBase}/ops/pods/jvm`, { headers: { Authorization: `Bearer ${token}` } }),
                fetch(`${apiBase}/ops/kafka`, { headers: { Authorization: `Bearer ${token}` } }),
            ]);
            if (podRes.ok) setPods(await podRes.json());
            if (kafkaRes.ok) setKafka(await kafkaRes.json());
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchAllTelemetry();
    }, [token]);

    const runAiJvmAnalysis = async () => {
        setAnalyzing(true);
        setReport(null);
        try {
            const res = await fetch(`${apiBase}/ops/pods/jvm/analyze`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok) setReport(await res.json());
        } finally {
            setAnalyzing(false);
        }
    };

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
                <div>
                    <h2>🩺 Cluster Observability: JVM Pods &amp; Apache Kafka</h2>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        Visual Heap/Stack gauges, Thread distribution, Kafka Consumer Lag &amp; AI SRE Bottleneck Analysis
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                    <button className="btn" onClick={fetchAllTelemetry} disabled={loading}>
                        {loading ? 'Refreshing...' : '↻ Refresh All'}
                    </button>
                    <button className="btn btn-primary" onClick={runAiJvmAnalysis} disabled={analyzing || pods.length === 0}>
                        {analyzing ? '🧠 Diagnosing...' : '🔍 AI Bottleneck Diagnosis'}
                    </button>
                </div>
            </div>

            {report && (
                <div className="pod-card" style={{ marginBottom: 24, borderColor: 'var(--accent)' }}>
                    <div className="status-banner" style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
                        AI SRE Verdict: {report.overallStatus} — {report.executiveSummary}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginBottom: 12 }}>
                        <div style={{ background: 'var(--bg-column)', padding: 12, borderRadius: 8 }}>
                            <strong>🧠 Heap &amp; GC</strong>
                            <p style={{ fontSize: '0.84rem', marginTop: 4, color: 'var(--text-secondary)' }}>{report.heapAndGcAnalysis}</p>
                        </div>
                        <div style={{ background: 'var(--bg-column)', padding: 12, borderRadius: 8 }}>
                            <strong>🧵 Threads &amp; Stacks</strong>
                            <p style={{ fontSize: '0.84rem', marginTop: 4, color: 'var(--text-secondary)' }}>{report.threadAndStackAnalysis}</p>
                        </div>
                    </div>
                    {report.tuningRecommendations?.length > 0 && (
                        <ul style={{ paddingLeft: 20, fontSize: '0.84rem', color: '#10b981' }}>
                            {report.tuningRecommendations.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                    )}
                </div>
            )}

            {kafka && <KafkaClusterPanel kafka={kafka} />}

            <div className="pod-grid">
                {pods.map((pod) => (
                    <PodJvmCard key={pod.podName} pod={pod} />
                ))}
            </div>
        </div>
    );
}
