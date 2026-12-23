export interface ConsumerGroupStats {
    groupId: string;
    state: string;
    activeMembers: number;
    committedOffset: number;
    totalLag: number;
}

export interface KafkaClusterSnapshot {
    status: string;
    clusterId: string;
    brokerCount: number;
    topicName: string;
    partitionCount: number;
    totalMessagesPublished: number;
    consumerGroups: ConsumerGroupStats[];
}

export function KafkaClusterPanel({ kafka }: { kafka: KafkaClusterSnapshot }) {
    const totalLag = kafka.consumerGroups.reduce((acc, g) => acc + g.totalLag, 0);

    return (
        <div className="kafka-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>📨 Apache Kafka Event Broker ({kafka.topicName})</strong>
                <span className="count-badge" style={{ color: kafka.status === 'ONLINE' ? '#10b981' : '#ef4444' }}>
          ● {kafka.status} (Brokers: {kafka.brokerCount})
        </span>
            </div>

            <div className="kpi-strip">
                <div className="kpi-box">
                    <div className="kpi-val">{kafka.partitionCount}</div>
                    <div className="kpi-lbl">Topic Partitions</div>
                </div>
                <div className="kpi-box">
                    <div className="kpi-val">{kafka.totalMessagesPublished}</div>
                    <div className="kpi-lbl">Events Published</div>
                </div>
                <div className="kpi-box">
                    <div className="kpi-val">{kafka.consumerGroups.length}</div>
                    <div className="kpi-lbl">Consumer Groups</div>
                </div>
                <div className="kpi-box">
                    <div className="kpi-val" style={{ color: totalLag > 0 ? '#f59e0b' : '#10b981' }}>
                        {totalLag}
                    </div>
                    <div className="kpi-lbl">Unprocessed Lag</div>
                </div>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
                {kafka.consumerGroups.map((g) => (
                    <div
                        key={g.groupId}
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: 'var(--bg-column)',
                            padding: '10px 14px',
                            borderRadius: 8,
                            fontSize: '0.84rem',
                        }}
                    >
                        <div>
                            <strong style={{ fontFamily: 'monospace' }}>{g.groupId}</strong>{' '}
                            <span style={{ color: 'var(--text-secondary)' }}>
                ({g.state} • {g.activeMembers} member)
              </span>
                        </div>
                        <div style={{ fontFamily: 'monospace' }}>
                            Offset: <strong>{g.committedOffset}</strong> |{' '}
                            <span style={{ color: g.totalLag > 0 ? '#f59e0b' : '#10b981', fontWeight: 700 }}>
                Lag: {g.totalLag}
              </span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
