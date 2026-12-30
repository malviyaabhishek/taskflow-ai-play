import React, { useState } from 'react';

interface Props {
    rawOutput: string;
}

export const McpResultRenderer: React.FC<Props> = ({ rawOutput }) => {
    const [showRaw, setShowRaw] = useState(false);

    let parsed: unknown = null;
    let isJson = false;
    try {
        parsed = JSON.parse(rawOutput);
        isJson = typeof parsed === 'object' && parsed !== null;
    } catch {
        isJson = false;
    }

    const renderStructured = () => {
        if (!isJson) {
            return <div style={{ fontSize: '0.85rem', lineHeight: 1.5 }}>{rawOutput}</div>;
        }

        // 1. Array of Tasks (e.g. listTasks)
        if (Array.isArray(parsed)) {
            if (parsed.length === 0) {
                return <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>No tasks found on the board.</div>;
            }
            return (
                <div style={{ display: 'grid', gap: 8 }}>
                    {parsed.map((item: any, idx: number) => (
                        <div
                            key={item.id || idx}
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '8px 12px',
                                borderRadius: 6,
                                background: 'rgba(148, 163, 184, 0.08)',
                                border: '1px solid rgba(148, 163, 184, 0.18)',
                                gap: 8,
                            }}
                        >
                            <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 600, fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {item.title || item.name || `Item #${idx + 1}`}
                                </div>
                                {item.assignee && (
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>@{item.assignee}</div>
                                )}
                            </div>
                            {item.status && (
                                <span
                                    className="count-badge"
                                    style={{
                                        fontSize: '0.72rem',
                                        color: item.status === 'DONE' ? '#10b981' : item.status === 'IN_PROGRESS' ? '#38bdf8' : '#f59e0b',
                                    }}
                                >
                  {item.status}
                </span>
                            )}
                        </div>
                    ))}
                </div>
            );
        }

        const obj = parsed as Record<string, any>;

        // 2. JVM Metrics Payload (contains heap / memory / uptime fields)
        const usedMb = obj.heapUsedMb ?? obj.usedHeapMb ?? obj.heapUsed;
        const maxMb = obj.heapMaxMb ?? obj.maxHeapMb ?? obj.heapMax;
        if (typeof usedMb === 'number' && typeof maxMb === 'number' && maxMb > 0) {
            const pct = Math.min(100, Math.round((usedMb / maxMb) * 100));
            const barColor = pct > 85 ? '#ef4444' : pct > 65 ? '#f59e0b' : '#10b981';

            return (
                <div style={{ display: 'grid', gap: 10 }}>
                    <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 4 }}>
                            <span>JVM Heap Utilization</span>
                            <strong style={{ color: barColor }}>
                                {usedMb.toFixed(1)} MB / {maxMb.toFixed(1)} MB ({pct}%)
                            </strong>
                        </div>
                        <div style={{ height: 8, borderRadius: 4, background: 'rgba(148, 163, 184, 0.2)', overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: barColor, transition: 'width 0.3s ease' }} />
                        </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                        {Object.entries(obj).map(([k, v]) => (
                            <div key={k} style={{ padding: '6px 10px', borderRadius: 6, background: 'rgba(148, 163, 184, 0.08)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{k}</div>
                                <div style={{ fontFamily: 'monospace', fontWeight: 600, fontSize: '0.82rem' }}>{String(v)}</div>
                            </div>
                        ))}
                    </div>
                </div>
            );
        }

        // 3. Generic Key-Value Object (e.g. single created Task)
        return (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                {Object.entries(obj).map(([k, v]) => (
                    <div key={k} style={{ padding: '8px 10px', borderRadius: 6, background: 'rgba(148, 163, 184, 0.08)' }}>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>{k}</div>
                        <div style={{ fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 600, wordBreak: 'break-word', marginTop: 2 }}>
                            {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                        </div>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div style={{ background: 'var(--bg-column)', padding: '12px 14px', borderRadius: 8, borderLeft: '3px solid #10b981', minWidth: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong style={{ color: '#10b981', fontSize: '0.85rem' }}>✅ Tool Execution Output</strong>
                {isJson && (
                    <button className="tab-btn" style={{ fontSize: '0.72rem', padding: '2px 8px' }} onClick={() => setShowRaw(!showRaw)}>
                        {showRaw ? '📊 Visual View' : '{ } Raw JSON'}
                    </button>
                )}
            </div>

            {showRaw ? (
                <pre style={{ margin: 0, fontSize: '0.78rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 280, overflowY: 'auto' }}>
          {JSON.stringify(parsed, null, 2)}
        </pre>
            ) : (
                renderStructured()
            )}
        </div>
    );
};
