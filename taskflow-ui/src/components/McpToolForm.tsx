import React from 'react';
import {type McpTool} from '../services/mcpClient';
import { McpResultRenderer } from './McpResultRenderer';

interface Props {
    tools: McpTool[];
    selected: McpTool | null;
    args: Record<string, string>;
    output: string | null;
    busy: boolean;
    onSelect: (tool: McpTool) => void;
    onArgChange: (key: string, val: string) => void;
    onExecute: () => void;
}

export const McpToolForm: React.FC<Props> = ({
                                                 tools,
                                                 selected,
                                                 args,
                                                 output,
                                                 busy,
                                                 onSelect,
                                                 onArgChange,
                                                 onExecute,
                                             }) => {
    const boxStyle: React.CSSProperties = {
        background: 'var(--bg-column)',
        padding: '12px 14px',
        borderRadius: 8,
        fontSize: '0.84rem',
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
        <div className="kafka-panel" style={{display: 'flex', flexDirection: 'column', gap: 12}}>
            <strong>🛠️ Discovered @Tool Schemas ({tools.length})</strong>

            {tools.length === 0 ? (
                <div style={{...boxStyle, color: 'var(--text-secondary)'}}>
                    Click <strong>⚡ Connect & Discover</strong> above to fetch your live Spring
                    AI <code>@Tool</code> schemas.
                </div>
            ) : (
                <>
                    <div style={{display: 'flex', gap: 6, flexWrap: 'wrap'}}>
                        {tools.map(t => (
                            <button
                                key={t.name}
                                className={`tab-btn ${selected?.name === t.name ? 'active' : ''}`}
                                onClick={() => onSelect(t)}
                            >
                                {t.name}
                            </button>
                        ))}
                    </div>

                    {selected && (
                        <div style={{...boxStyle, display: 'grid', gap: 10}}>
                            <div style={{color: 'var(--text-secondary)'}}>{selected.description}</div>
                            {Object.entries(selected.inputSchema?.properties || {}).map(([k, s]) => (
                                <div key={k} style={{display: 'grid', gap: 4}}>
                                    <label style={{fontFamily: 'monospace', fontSize: '0.8rem'}}>
                                        {k} <span
                                        style={{color: 'var(--text-secondary)'}}>({s.description || s.type})</span>
                                    </label>
                                    <input
                                        style={inputStyle}
                                        value={args[k] || ''}
                                        onChange={e => onArgChange(k, e.target.value)}
                                    />
                                </div>
                            ))}
                            <button className="tab-btn active" onClick={onExecute} disabled={busy}>
                                ▶ Execute tools/call
                            </button>
                        </div>
                    )}
                </>
            )}
            {output && <McpResultRenderer rawOutput={output} />}
        </div>
    );
};
