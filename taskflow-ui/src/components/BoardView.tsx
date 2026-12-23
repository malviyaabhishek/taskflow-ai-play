import { useState } from 'react';
import { type Task } from '../store/taskEventReducer';

const COLUMNS: { key: Task['status']; label: string }[] = [
    { key: 'TODO', label: 'To Do' },
    { key: 'IN_PROGRESS', label: 'In Progress' },
    { key: 'DONE', label: 'Completed' },
];

export function BoardView({
                              tasks,
                              token,
                              apiBase,
                          }: {
    tasks: Task[];
    token: string;
    apiBase: string;
}) {
    const [title, setTitle] = useState('');
    const [inspectTask, setInspectTask] = useState<Task | null>(null);
    const [replayVersion, setReplayVersion] = useState<number>(1);
    const [replaySnapshot, setReplaySnapshot] = useState<Task | null>(null);
    const [taskEvents, setTaskEvents] = useState<any[]>([]);

    const createTask = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) return;
        await fetch(`${apiBase}/tasks`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ title }),
        });
        setTitle('');
    };

    const moveTask = async (taskId: string, status: Task['status']) => {
        await fetch(`${apiBase}/tasks/${taskId}/status`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ status }),
        });
    };

    const openTimeTravel = async (task: Task) => {
        setInspectTask(task);
        setReplayVersion(task.version);
        setReplaySnapshot(task);
        const res = await fetch(`${apiBase}/tasks/${task.id}/events`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) setTaskEvents(await res.json());
    };

    const handleScrubVersion = async (version: number) => {
        if (!inspectTask) return;
        setReplayVersion(version);
        const res = await fetch(`${apiBase}/tasks/${inspectTask.id}/replay?upToVersion=${version}`, {
            headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) setReplaySnapshot(await res.json());
    };

    return (
        <>
            <form className="create-bar" onSubmit={createTask}>
                <input
                    className="input-field"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="What needs to be done? (Dispatches CreateTaskCommand)"
                />
                <button type="submit" className="btn btn-primary">+ Add Task</button>
            </form>

            <main className="board-grid">
                {COLUMNS.map(({ key, label }) => {
                    const items = tasks.filter((t) => t.status === key);
                    return (
                        <section key={key} className="column">
                            <div className="column-header">
                                <span className="column-title">{label}</span>
                                <span className="count-badge">{items.length}</span>
                            </div>

                            {items.map((task) => (
                                <article key={task.id} className="task-card">
                                    <div className="task-title">{task.title}</div>
                                    <div className="task-meta">
                                        <span>👤 {task.assignee}</span>
                                        <span className="version-tag">v{task.version}</span>
                                    </div>
                                    <div className="card-actions">
                                        {key !== 'TODO' && (
                                            <button className="btn btn-sm" onClick={() => moveTask(task.id, 'TODO')}>← To Do</button>
                                        )}
                                        {key !== 'IN_PROGRESS' && (
                                            <button className="btn btn-sm" onClick={() => moveTask(task.id, 'IN_PROGRESS')}>In Progress</button>
                                        )}
                                        {key !== 'DONE' && (
                                            <button className="btn btn-sm" onClick={() => moveTask(task.id, 'DONE')}>Done ✓</button>
                                        )}
                                        <button className="btn btn-sm" onClick={() => openTimeTravel(task)}>🕒 History</button>
                                    </div>
                                </article>
                            ))}
                        </section>
                    );
                })}
            </main>

            {inspectTask && replaySnapshot && (
                <div style={{
                    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50
                }}>
                    <div style={{
                        background: 'var(--bg-surface)', border: '1px solid var(--border-color)',
                        borderRadius: 14, padding: 24, maxWidth: 520, width: '90%', boxShadow: 'var(--shadow-md)'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
                            <h3>🕒 Time-Travel Debugger</h3>
                            <button className="btn btn-sm" onClick={() => setInspectTask(null)}>✕ Close</button>
                        </div>

                        <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: 8 }}>
                            Replaying up to <strong>Version {replayVersion}</strong> of {inspectTask.version}
                        </label>
                        <input
                            type="range"
                            min={1}
                            max={inspectTask.version}
                            value={replayVersion}
                            onChange={(e) => handleScrubVersion(Number(e.target.value))}
                            style={{ width: '100%', marginBottom: 16 }}
                        />

                        <div style={{
                            background: 'var(--bg-column)', padding: 14, borderRadius: 10,
                            border: '1px solid var(--border-color)', marginBottom: 16
                        }}>
                            <div><strong>Title:</strong> {replaySnapshot.title}</div>
                            <div><strong>Status at v{replaySnapshot.version}:</strong> {replaySnapshot.status}</div>
                            <div><strong>Assignee:</strong> {replaySnapshot.assignee}</div>
                        </div>

                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            <strong>Event Audit Log ({taskEvents.length} events):</strong>
                            <ul style={{ marginTop: 6, paddingLeft: 18 }}>
                                {taskEvents.map((ev) => (
                                    <li key={ev.eventId}>
                                        <code>v{ev.version}</code> — <strong>{ev.eventType}</strong> by @{ev.actor} ({new Date(ev.occurredAt).toLocaleTimeString()})
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
