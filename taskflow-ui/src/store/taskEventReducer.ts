export interface Task {
    id: string;
    title: string;
    assignee: string;
    status: 'TODO' | 'IN_PROGRESS' | 'DONE';
    version: number;
}

export type DomainEvent =
    | {
    type: 'TaskCreatedEvent';
    eventId: string;
    taskId: string;
    title: string;
    assignee: string;
    occurredAt: string;
    version: number;
}
    | {
    type: 'TaskStatusChangedEvent';
    eventId: string;
    taskId: string;
    newStatus: 'TODO' | 'IN_PROGRESS' | 'DONE';
    occurredAt: string;
    version: number;
}
    | { type: 'HYDRATE_SNAPSHOT'; tasks: Task[] };

export interface EventSourcedState {
    tasks: Record<string, Task>;
    eventLog: DomainEvent[];
}

export function taskEventReducer(
    state: EventSourcedState,
    event: DomainEvent
): EventSourcedState {
    switch (event.type) {
        case 'HYDRATE_SNAPSHOT': {
            const map: Record<string, Task> = {};
            event.tasks.forEach((t) => (map[t.id] = t));
            return { ...state, tasks: map };
        }
        case 'TaskCreatedEvent': {
            // Idempotency check: skip if we already projected this eventId
            if (state.eventLog.some((e) => 'eventId' in e && e.eventId === event.eventId)) {
                return state;
            }
            return {
                tasks: {
                    ...state.tasks,
                    [event.taskId]: {
                        id: event.taskId,
                        title: event.title,
                        assignee: event.assignee,
                        status: 'TODO',
                        version: event.version,
                    },
                },
                eventLog: [event, ...state.eventLog],
            };
        }
        case 'TaskStatusChangedEvent': {
            if (state.eventLog.some((e) => 'eventId' in e && e.eventId === event.eventId)) {
                return state;
            }
            const existing = state.tasks[event.taskId];
            if (!existing) return state;
            return {
                tasks: {
                    ...state.tasks,
                    [event.taskId]: {
                        ...existing,
                        status: event.newStatus,
                        version: event.version,
                    },
                },
                eventLog: [event, ...state.eventLog],
            };
        }
    }
}
