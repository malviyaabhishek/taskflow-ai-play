import React, { useState } from 'react';
import { type McpTool, type RpcLog, sendMcpRpc } from '../services/mcpClient';
import { McpToolForm } from './McpToolForm';
import { McpWireLogs } from './McpWireLogs';

const PRESETS: { label: string; tool: string; args: Record<string, string> }[] = [
    { label: '📋 List Tasks', tool: 'list_tasks', args: {} },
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
            const infoName = init.parsed?.result?.serverInfo?.name;
            setServerName(typeof infoName === 'string' ? infoName : 'taskflow-mcp-server');

            await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json, text/event-stream',
                    ...(init.sessionId ? { 'Mcp-Session-Id': init.sessionId } : {}),
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
            });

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
            pushLog({ id: Date.now(), direction: 'SERVER -> CLIENT', method: 'ERROR', isError: true, payload: message, timestamp: new Date().toLocaleTimeString() });
        } finally {
            setBusy(false);
        }
    };

    const runTool = async (name: string, toolArgs: Record<string, string>) => {
        setBusy(true);
        try {
            const res = await sendMcpRpc(endpoint, 'tools/call', { name, arguments: toolArgs }, sessionId, token, pushLog);
            setOutput(res.parsed?.result?.content?.[0]?.text || JSON.stringify(res.parsed?.result, null, 2));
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

    const inputStyle: React.CSSProperties = {
        background: 'var(--bg-column)',
        color: 'inherit',
        border: '1px solid rgba(148, 163, 184, 0.3)',
        borderRadius: 6,
        padding: '7px 10px',
        fontSize: '0.84rem',
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="kafka-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <strong>🔌 Model Context Protocol (MCP) Client Workbench</strong>
                    <span className="count-badge" style={{ color: serverName ? '#10b981' : errorMsg ? '#ef4444' : '#f59e0b' }}>
            ● {serverName ? `CONNECTED (${serverName})` : errorMsg ? `ERROR: ${errorMsg}` : 'DISCONNECTED'}
          </span>
                </div>

                <div className="kpi-strip">
                    <div className="kpi-box"><div className="kpi-val">{tools.length}</div><div className="kpi-lbl">Discovered Tools</div></div>
                    <div className="kpi-box"><div className="kpi-val">{logs.length}</div><div className="kpi-lbl">JSON-RPC Frames</div></div>
                    <div className="kpi-box"><div className="kpi-val" style={{ fontSize: '0.9rem', fontFamily: 'monospace' }}>{sessionId ? sessionId.slice(0, 8) + '...' : 'NONE'}</div><div className="kpi-lbl">Mcp-Session-Id</div></div>
                    <div className="kpi-box"><div className="kpi-val" style={{ color: token ? '#10b981' : '#f59e0b' }}>{token ? 'JWT' : 'ANON'}</div><div className="kpi-lbl">Auth Mode</div></div>
                </div>

                <div style={{ display: 'grid', gap: 10 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <input style={{ ...inputStyle, flex: 1, fontFamily: 'monospace' }} value={endpoint} onChange={e => setEndpoint(e.target.value)} />
                        <button className="tab-btn active" onClick={() => void connect()} disabled={busy}>{serverName ? '↻ Re-Sync' : '⚡ Connect & Discover'}</button>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>Quick Presets:</span>
                        {PRESETS.map(p => (
                            <button key={p.label} className="tab-btn" disabled={busy || !serverName} onClick={() => void runTool(p.tool, p.args)}>{p.label}</button>
                        ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <input style={{ ...inputStyle, flex: 1 }} placeholder='Ask MCP in plain English (e.g. "Check JVM memory" or "Create task for Kafka")...' value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => e.key === 'Enter' && void runPrompt()} />
                        <button className="tab-btn active" onClick={() => void runPrompt()} disabled={busy || !serverName || !prompt.trim()}>🤖 Dispatch</button>
                    </div>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.2fr)', gap: 16 }}>
            <McpToolForm
                    tools={tools}
                    selected={selected}
                    args={args}
                    output={output}
                    busy={busy}
                    onSelect={t => { setSelected(t); setArgs({}); }}
                    onArgChange={(k, val) => setArgs(prev => ({ ...prev, [k]: val }))}
                    onExecute={() => { if (selected) void runTool(selected.name, args); }}
                />
                <McpWireLogs logs={logs} onClear={() => setLogs([])} />
            </div>
        </div>
    );
};
