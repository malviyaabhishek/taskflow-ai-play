import { useState } from 'react';
import ReactMarkdown from 'react-markdown';

interface RecommendedTask {
    title: string;
    assignee: string;
    priority: string;
    rationale: string;
}

interface SprintPlan {
    sprintGoalSummary: string;
    proposedTasks: RecommendedTask[];
    detectedRisks: string[];
}

export function AiWorkspaceView({ token, apiBase }: { token: string; apiBase: string }) {
    const [persona, setPersona] = useState<'coach' | 'roast' | 'pirate' | 'sports'>('coach');
    const [aiOutput, setAiOutput] = useState<string>('');
    const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
    const [aiGoal, setAiGoal] = useState<string>('');
    const [isExecutingGoal, setIsExecutingGoal] = useState<boolean>(false);
    const [sprintPlan, setSprintPlan] = useState<SprintPlan | null>(null);
    const [isDraftingPlan, setIsDraftingPlan] = useState<boolean>(false);

    const runAiAnalysis = async () => {
        if (isAnalyzing) return;
        setIsAnalyzing(true);
        setAiOutput('');
        try {
            const response = await fetch(`${apiBase}/ai/analyze/stream?persona=${persona}`, {
                headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
            });
            if (!response.body) return;
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';

            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() ?? '';
                for (const line of lines) {
                    if (line.startsWith('data:')) {
                        const tokenStr = line.startsWith('data: ') ? line.slice(6) : line.slice(5);
                        setAiOutput((prev) => prev + (tokenStr === '' ? '\n' : tokenStr));
                    }
                }
            }
        } catch {
            setAiOutput('⚠️ Could not reach Ollama AI service.');
        } finally {
            setIsAnalyzing(false);
        }
    };

    const runAiGoal = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!aiGoal.trim() || isExecutingGoal) return;
        setIsExecutingGoal(true);
        setAiOutput('🤖 Autonomous agent is planning and executing tools on your board...');
        try {
            const res = await fetch(`${apiBase}/ai/goal`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ goal: aiGoal }),
            });
            const data = await res.json();
            setAiOutput(data.result || 'Goal completed.');
            setAiGoal('');
        } catch {
            setAiOutput('⚠️ Agent failed to execute goal.');
        } finally {
            setIsExecutingGoal(false);
        }
    };

    const draftSprintPlan = async () => {
        if (!aiGoal.trim() || isDraftingPlan) return;
        setIsDraftingPlan(true);
        setSprintPlan(null);
        try {
            const res = await fetch(`${apiBase}/ai/plan`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ goal: aiGoal }),
            });
            if (res.ok) setSprintPlan(await res.json());
        } finally {
            setIsDraftingPlan(false);
        }
    };

    const approveProposedTask = async (task: RecommendedTask, index: number) => {
        await fetch(`${apiBase}/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ title: task.title, assignee: task.assignee }),
        });
        setSprintPlan((prev) =>
            prev ? { ...prev, proposedTasks: prev.proposedTasks.filter((_, i) => i !== index) } : null
        );
    };

    return (
        <section className="ai-panel" style={{ marginTop: 0 }}>
            <div className="ai-controls">
                <div>
                    <h3>✨ Ollama AI Co-Pilot &amp; Retrospective ({persona.toUpperCase()})</h3>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Autonomous tool calling, structured sprint planning &amp; event-log RAG via llama3.2
          </span>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                    <select
                        className="persona-select"
                        value={persona}
                        onChange={(e) => setPersona(e.target.value as any)}
                        disabled={isAnalyzing}
                    >
                        <option value="coach">🧠 Agile Coach</option>
                        <option value="roast">🔥 Standup Roast</option>
                        <option value="pirate">🏴‍☠️ Pirate Captain</option>
                        <option value="sports">🎙️ ESPN Commentator</option>
                    </select>

                    <button className="btn btn-primary" onClick={runAiAnalysis} disabled={isAnalyzing}>
                        {isAnalyzing ? 'Streaming...' : '▶ Analyze Events'}
                    </button>
                </div>
            </div>

            <form onSubmit={runAiGoal} style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
                <input
                    className="input-field"
                    value={aiGoal}
                    onChange={(e) => setAiGoal(e.target.value)}
                    placeholder="Enter an objective or command for the AI Agent..."
                    disabled={isExecutingGoal || isDraftingPlan}
                />
                <button type="submit" className="btn btn-primary" disabled={isExecutingGoal || isDraftingPlan}>
                    {isExecutingGoal ? 'Agent Working...' : '🤖 Execute Goal'}
                </button>
                <button type="button" className="btn" onClick={draftSprintPlan} disabled={isDraftingPlan || isExecutingGoal}>
                    {isDraftingPlan ? 'Drafting...' : '📋 Draft Plan'}
                </button>
            </form>

            {sprintPlan && (
                <div style={{
                    background: 'var(--bg-column)', border: '1px solid var(--border-color)',
                    borderRadius: 10, padding: 16, marginBottom: 16
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                        <strong>📋 Proposed Sprint Plan: {sprintPlan.sprintGoalSummary}</strong>
                        <button className="btn btn-sm" onClick={() => setSprintPlan(null)}>✕ Dismiss</button>
                    </div>

                    {sprintPlan.detectedRisks?.length > 0 && (
                        <div style={{ fontSize: '0.82rem', color: '#f59e0b', marginBottom: 12 }}>
                            <strong>⚠️ Detected Risks:</strong> {sprintPlan.detectedRisks.join(' • ')}
                        </div>
                    )}

                    <div style={{ display: 'grid', gap: 10 }}>
                        {sprintPlan.proposedTasks.map((t, idx) => (
                            <div key={idx} style={{
                                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                                background: 'var(--bg-surface)', padding: '10px 14px', borderRadius: 8,
                                border: '1px solid var(--border-color)'
                            }}>
                                <div>
                                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                                        [{t.priority}] {t.title} <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>(@{t.assignee})</span>
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{t.rationale}</div>
                                </div>
                                <button className="btn btn-primary btn-sm" onClick={() => approveProposedTask(t, idx)}>
                                    ✓ Approve &amp; Create
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="ai-output-box">
                {aiOutput ? (
                    <ReactMarkdown>{aiOutput}</ReactMarkdown>
                ) : (
                    'Select a persona to stream event analytics, or enter a goal above to execute tools or draft a sprint plan...'
                )}
            </div>
        </section>
    );
}
