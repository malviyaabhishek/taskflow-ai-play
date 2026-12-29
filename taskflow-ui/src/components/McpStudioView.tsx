import React, { useEffect, useState } from 'react';
import { type McpTool, type RpcLog, sendMcpRpc } from '../services/mcpClient';
import { mcpStyles as S } from './mcpStyles';

const PRESETS: { label: string; tool: string; args: Record<string, string> }[] = [
    { label: '📋 List Tasks', tool: 'listCurrentTasks', args: {} },
    { label: '➕ Create Kafka Task', tool: 'createTask', args: { title: 'Audit Kafka lag', assignee: 'mcp-agent' } },
    { label: '🩺 Inspect Pod JVM', tool: 'inspectPodJvmMetrics', args: {} },
];

export const McpStudioView: React.FC<{ token?: string }> = ({ token }) => {
    const [endpoint, setEndpoint] = useState('http://localhost:8080/mcp');
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [serverName, setServerName] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [tools, setTools] = useState<McpTool[]>([]);
    const [selected, setSelected] = useState<McpTool | null>(null);
    const [args, setArgs] = useState<Record<string, string>>({});
    const [output, setOutput] = useState<string | null>(null);
    const [prompt, setPrompt] = useState('');
    const [logs, setLogs] = useState<RpcLog[]>([]);
    const [busy, setBusy] = useState(false);

    const pushLog = (entry: RpcLog) => setLogs(prev => [entry, ...prev.slice(0, 29)]);

    const connect = async () => {
        setBusy(true);
        setOutput(null);
        setErrorMsg(null);
        try {
            const init = await sendMcpRpc(
                endpoint,
                'initialize',
                { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'taskflow-studio', version: '1.0' } },
                null,
                token,
                pushLog
            );
            setSessionId(init.sessionId);
            setServerName(init.parsed.result?.serverInfo?.name || 'taskflow-mcp-server');

            const infoName = init.parsed?.result?.serverInfo?.name;
            setServerName(typeof infoName === 'string' ? infoName : 'taskflow-mcp-server');

            const list = await sendMcpRpc(endpoint, 'tools/list', {}, init.sessionId, token, pushLog);
            const rawTools = list.parsed?.result?.tools;
            const discovered: McpTool[] = Array.isArray(rawTools) ? rawTools : [];
            setTools(discovered);
            setSelected(discovered[0] || null);
            setArgs({});
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : String(e);
            setServerName(null);
            setErrorMsg(message);
            pushLog({
                id: Date.now(),
                direction: 'SERVER -> CLIENT',
                method: 'CONNECTION_ERROR',
                isError: true,
                payload: message,
                timestamp: new Date().toLocaleTimeString(),
            });
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        void connect();
    }, []);

    const runTool = async (name: string, toolArgs: Record<string, string>) => {
        setBusy(true);
        try {
            const res = await sendMcpRpc(endpoint, 'tools/call', { name, arguments: toolArgs }, sessionId, token, pushLog);
            setOutput(res.parsed.result?.content?.[0]?.text || JSON.stringify(res.parsed.result, null, 2));
        } catch (e: unknown) {
            setErrorMsg(e instanceof Error ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };

    const runPrompt = async () => {
        const q = prompt.toLowerCase();
        if (!q) return;
        if (q.includes('jvm') || q.includes('memory')) await runTool('inspectPodJvmMetrics', {});
        else if (q.includes('create') || q.includes('add')) await runTool('createTask', { title: prompt, assignee: 'llama3.2-mcp' });
        else await runTool('listCurrentTasks', {});
        setPrompt('');
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '4px 0' }}>
            <div style={S.card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#f8fafc' }}>🔌 TaskFlow MCP Client Workbench</h3>
                        <div style={{ fontSize: 12, marginTop: 4 }}>
                            {serverName ? (
                                <span style={{ color: '#34d399' }}>● Connected to {serverName} ({tools.length} tools)</span>
                            ) : errorMsg ? (
                                <span style={{ color: '#f87171' }}>● Connection failed: {errorMsg}</span>
                            ) : (
                                <span style={{ color: '#fbbf24' }}>● Connecting to MCP Server...</span>
                            )}
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, minWidth: 360 }}>
                        <input style={{ ...S.input, flex: 1 }} value={endpoint} onChange={e => setEndpoint(e.target.value)} />
                        <button style={{ ...S.btnPrimary, opacity: busy ? 0.6 : 1 }} onClick={() => void connect()} disabled={busy}>
                            {serverName ? '↻ Re-Sync' : '⚡ Connect'}
                        </button>
                    </div>
                </div>

                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid #1e293b', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>Quick Presets:</span>
                        {PRESETS.map(p => (
                            <button key={p.label} style={S.btnSecondary} disabled={busy} onClick={() => void runTool(p.tool, p.args)}>
                                {p.label}
                            </button>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <input
                            style={{ ...S.input, flex: 1 }}
                            placeholder='Ask MCP in plain English (e.g. "Check JVM memory" or "Create task to test Kafka")...'
                            value={prompt}
                            onChange={e => setPrompt(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && void runPrompt()}
                        />
                        <button style={S.btnPrimary} onClick={() => void runPrompt()} disabled={busy || !prompt.trim()}>
                            🤖 Dispatch
                        </button>
                    </div>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={S.card}>
                        <h4 style={{ margin: '0 0 12px', fontSize: 14, color: '#e2e8f0' }}>🛠️ Discovered MCP Tools ({tools.length})</h4>
                        {tools.length === 0 ? (
                            <div style={{ fontSize: 13, color: '#94a3b8' }}>No tools loaded yet. Click Connect to run tools/list.</div>
                        ) : (
                            <>
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                                    {tools.map(t => (
                                        <button key={t.name} style={selected?.name === t.name ? S.pillActive : S.btnSecondary} onClick={() => { setSelected(t); setArgs({}); }}>
                                            {t.name}
                                        </button>
                                    ))}
                                </div>
                                {selected && (
                                    <div style={{ borderTop: '1px solid #1e293b', paddingTop: 12 }}>
                                        <p style={{ fontSize: 12, color: '#94a3b8', margin: '0 0 12px' }}>{selected.description}</p>
                                        {Object.entries(selected.inputSchema?.properties || {}).map(([k, s]) => (
                                            <div key={k} style={{ marginBottom: 10 }}>
                                                <label style={{ fontSize: 12, display: 'block', color: '#cbd5e1', marginBottom: 4 }}>
                                                    {k} <span style={{ color: '#64748b' }}>({s.description || s.type})</span>
                                                </label>
                                                <input style={{ ...S.input, width: '100%', boxSizing: 'border-box' }} value={args[k] || ''} onChange={e => setArgs({ ...args, [k]: e.target.value })} />
                                            </div>
                                        ))}
                                        <button style={S.btnPrimary} onClick={() => void runTool(selected.name, args)} disabled={busy}>
                                            ▶ Execute tools/call
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {output && (
                        <div style={{ ...S.card, borderLeft: '4px solid #10b981' }}>
                            <h4 style={{ margin: '0 0 8px', fontSize: 14, color: '#34d399' }}>✅ Tool Result</h4>
                            <pre style={{ margin: 0, fontSize: 12, color: '#e2e8f0', whiteSpace: 'pre-wrap' }}>{output}</pre>
                        </div>
                    )}
                </div>

                <div style={{ ...S.card, maxHeight: 580, overflowY: 'auto' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                        <h4 style={{ margin: 0, fontSize: 14, color: '#e2e8f0' }}>📡 JSON-RPC 2.0 Wire Frames ({logs.length})</h4>
                        <button style={S.btnSecondary} onClick={() => setLogs([])}>Clear</button>
                    </div>
                    {logs.map(l => (
                        <div key={l.id} style={{ marginBottom: 10, padding: 10, borderRadius: 8, background: '#020617', border: `1px solid ${l.isError ? '#ef4444' : '#1e293b'}` }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: l.isError ? '#f87171' : '#38bdf8' }}>
                                <strong>{l.direction} • {l.method}</strong>
                                <span style={{ color: '#64748b' }}>{l.latencyMs !== undefined ? `${l.latencyMs}ms • ` : ''}{l.timestamp}</span>
                            </div>
                            <pre style={{ margin: '6px 0 0', fontSize: 11, color: '#cbd5e1', overflowX: 'auto' }}>{JSON.stringify(l.payload, null, 2)}</pre>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};
