import { useEffect, useState } from 'react';
import { NODES, EDGES, FLOWS, type ArchNode } from './topologyData.ts';

const NODE_W = 156;
const NODE_H = 68;

export function ArchitectureFlowView({ latestEvent }: { latestEvent: any }) {
    const [activeNodes, setActiveNodes] = useState<string[]>([]);
    const [activeEdges, setActiveEdges] = useState<string[]>([]);
    const [currentBanner, setCurrentBanner] = useState('Idle — Simulate a flow below or create/move a task!');
    const [currentPayload, setCurrentPayload] = useState('// Waiting for packet trace...');
    const [selectedNode, setSelectedNode] = useState<ArchNode>(NODES[2]);
    const [isPlaying, setIsPlaying] = useState(false);
    const [reverseEdges, setReverseEdges] = useState<string[]>([]);

    const playFlow = async (flowKey: 'WRITE' | 'AUTH' | 'AI', customPayload?: any) => {
        if (isPlaying) return;
        setIsPlaying(true);
        for (const s of FLOWS[flowKey]) {
            setActiveNodes(s.activeNodes);
            setActiveEdges(s.activeEdges);
            setReverseEdges(s.reverseEdges ?? []);
            setCurrentBanner(s.label);
            setCurrentPayload(customPayload && s.step === 7 ? JSON.stringify(customPayload) : s.payload);
            await new Promise((r) => setTimeout(r, 1100));
        }
        setActiveNodes([]);
        setActiveEdges([]);
        setReverseEdges([]);
        setCurrentBanner('✓ Flow completed cleanly across all Kubernetes services.');
        setIsPlaying(false);
    };

    useEffect(() => {
        if (latestEvent) playFlow('WRITE', latestEvent);
    }, [latestEvent?.eventId]);

    const getNodeCenter = (id: string) => {
        const n = NODES.find((item) => item.id === id)!;
        return { cx: n.x + NODE_W / 2, cy: n.y + NODE_H / 2 };
    };

    return (
        <div className="arch-container">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                    <h2>🗺️ Live System Topology &amp; Animated Packet Flow</h2>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        Interactive SVG data-flow map connected to your live SSE stream — click any node to inspect
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-sm" onClick={() => playFlow('AUTH')} disabled={isPlaying}>▶ OIDC Auth</button>
                    <button className="btn btn-primary btn-sm" onClick={() => playFlow('WRITE')} disabled={isPlaying}>▶ Event + Kafka Flow</button>
                    <button className="btn btn-sm" onClick={() => playFlow('AI')} disabled={isPlaying}>▶ Ollama AI RAG</button>
                </div>
            </div>

            <div className="packet-banner" style={{ marginTop: 16 }}>
                <div>
                    <div style={{ fontWeight: 700, color: '#f8fafc', marginBottom: 4 }}>{currentBanner}</div>
                    <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>{currentPayload}</div>
                </div>
                {isPlaying && <span className="live-pill"><span className="live-dot" /> Tracing</span>}
            </div>

            <div className="svg-topology-wrapper">
                <svg viewBox="0 0 880 420" style={{ width: '100%', minWidth: 740, height: 'auto', display: 'block' }}>
                    <defs>
                        <marker id="arrow-idle" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
                        </marker>
                        <marker id="arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
                        </marker>
                    </defs>

                    {EDGES.map((edge) => {
                        const isForward = activeEdges.includes(edge.id);
                        const isReverse = reverseEdges.includes(edge.id);
                        const isLit = isForward || isReverse;

                        const start = getNodeCenter(isReverse ? edge.to : edge.from);
                        const end = getNodeCenter(isReverse ? edge.from : edge.to);
                        const midX = (start.cx + end.cx) / 2;
                        const midY = (start.cy + end.cy) / 2;

                        return (
                            <g key={edge.id}>
                                <line
                                    x1={start.cx} y1={start.cy} x2={end.cx} y2={end.cy}
                                    className={isLit ? 'wire-active' : 'wire-idle'}
                                    markerEnd={isLit ? 'url(#arrow-active)' : 'url(#arrow-idle)'}
                                />
                                <rect x={midX - 44} y={midY - 10} width={88} height={18} rx={4} fill="var(--bg-surface)" stroke={isLit ? '#38bdf8' : 'var(--border-color)'} strokeWidth={1} />
                                <text x={midX} y={midY + 3} textAnchor="middle" fontSize="10" fontFamily="monospace" fill={isLit ? '#38bdf8' : 'var(--text-secondary)'} fontWeight={isLit ? 'bold' : 'normal'}>
                                    {edge.label}
                                </text>
                            </g>
                        );
                    })}

                    {NODES.map((node) => {
                        const isLit = activeNodes.includes(node.id);
                        const isSelected = selectedNode.id === node.id;
                        return (
                            <g key={node.id} transform={`translate(${node.x}, ${node.y})`} style={{ cursor: 'pointer' }} onClick={() => setSelectedNode(node)}>
                                <rect width={NODE_W} height={NODE_H} rx={12} fill={isLit ? 'rgba(56, 189, 248, 0.16)' : 'var(--bg-surface)'} stroke={isLit ? '#38bdf8' : isSelected ? 'var(--accent)' : 'var(--border-color)'} strokeWidth={isLit || isSelected ? 2.5 : 1.5} />
                                <text x={NODE_W / 2} y={24} textAnchor="middle" fontSize="16">{node.icon}</text>
                                <text x={NODE_W / 2} y={43} textAnchor="middle" fontSize="12" fontWeight="bold" fill="var(--text-primary)">{node.title}</text>
                                <text x={NODE_W / 2} y={58} textAnchor="middle" fontSize="10" fontFamily="monospace" fill="var(--text-secondary)">{node.sub}</text>
                            </g>
                        );
                    })}
                </svg>
            </div>

            <div style={{ background: 'var(--bg-column)', border: '1px solid var(--border-color)', borderRadius: 10, padding: 16 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    {selectedNode.icon} {selectedNode.title} <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>({selectedNode.sub})</span>
                </div>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>{selectedNode.desc}</p>
            </div>
        </div>
    );
}
