package com.allrounder.expert.service;

import com.allrounder.expert.command.CreateTaskCommand;
import com.allrounder.expert.command.MoveTaskCommand;
import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.strategy.TaskTransitionStrategy;
import org.springframework.stereotype.Service;

import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

@Service
public class TaskCommandHandler {

    private final EventStoreService eventStore;
    private final TaskTransitionStrategy transitionStrategy;

    // Per-task lock map to serialize mutations on the same aggregate
    private final ConcurrentHashMap<UUID, ReentrantLock> taskLocks = new ConcurrentHashMap<>();

    public TaskCommandHandler(EventStoreService eventStore, TaskTransitionStrategy transitionStrategy) {
        this.eventStore = eventStore;
        this.transitionStrategy = transitionStrategy;
    }

    public UUID handle(CreateTaskCommand cmd) {
        UUID newTaskId = UUID.randomUUID();
        TaskCreatedEvent event = TaskCreatedEvent.create(newTaskId, cmd.title(), cmd.assignee(), cmd.actor());
        eventStore.appendAndProject(event);
        return newTaskId;
    }

    public void handle(MoveTaskCommand cmd) {
        ReentrantLock lock = taskLocks.computeIfAbsent(cmd.taskId(), id -> new ReentrantLock());
        lock.lock();
        try {
            TaskAggregate aggregate = eventStore.loadAggregate(cmd.taskId());
            if (aggregate.getId() == null) {
                throw new IllegalArgumentException("Task not found: " + cmd.taskId());
            }

            // Validate workflow + JWT ownership rules
            transitionStrategy.validateTransition(aggregate, cmd.newStatus(), cmd.actor(), cmd.actorRoles());

            TaskStatusChangedEvent event = TaskStatusChangedEvent.create(
                    cmd.taskId(),
                    cmd.newStatus(),
                    cmd.actor(),
                    aggregate.getVersion() + 1
            );
            eventStore.appendAndProject(event);
        } finally {
            lock.unlock();
        }
    }
}
