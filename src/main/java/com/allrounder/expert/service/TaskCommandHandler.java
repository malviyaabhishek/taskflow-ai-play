package com.allrounder.expert.service;

import com.allrounder.expert.cache.config.lock.RedisDistributedLock;
import com.allrounder.expert.command.CreateTaskCommand;
import com.allrounder.expert.command.MoveTaskCommand;
import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.strategy.TaskTransitionStrategy;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

@Service
public class TaskCommandHandler {

    private final EventStoreService eventStore;
    private final TaskTransitionStrategy transitionStrategy;
    private final RedisDistributedLock distributedLock;

    // Layer 1: JVM-local striped lock per taskId
    private final ConcurrentHashMap<UUID, ReentrantLock> localTaskLocks = new ConcurrentHashMap<>();

    public TaskCommandHandler(EventStoreService eventStore,
                              TaskTransitionStrategy transitionStrategy,
                              RedisDistributedLock distributedLock) {
        this.eventStore = eventStore;
        this.transitionStrategy = transitionStrategy;
        this.distributedLock = distributedLock;
    }

    public UUID handle(CreateTaskCommand cmd) {
        UUID newTaskId = UUID.randomUUID();
        TaskCreatedEvent event = TaskCreatedEvent.create(newTaskId, cmd.title(), cmd.assignee(), cmd.actor());
        eventStore.appendAndProject(event);
        return newTaskId;
    }

    public void handle(MoveTaskCommand cmd) {
        // 1. Acquire local JVM striped lock first (queues same-node threads in memory)
        ReentrantLock localLock = localTaskLocks.computeIfAbsent(cmd.taskId(), id -> new ReentrantLock());
        localLock.lock();
        try {
            // 2. Acquire cluster-wide Redis distributed lock (coordinates across multiple instances)
            String redisKey = "lock:task:" + cmd.taskId();
            String lockToken = distributedLock.tryAcquire(
                    redisKey,
                    Duration.ofSeconds(10), // Auto-expire lease if node crashes
                    Duration.ofSeconds(5)   // Wait up to 5s to acquire
            );

            if (lockToken == null) {
                throw new IllegalStateException("Could not acquire distributed lock for task: " + cmd.taskId());
            }

            try {
                TaskAggregate aggregate = eventStore.loadAggregate(cmd.taskId());
                if (aggregate.getId() == null) {
                    throw new IllegalArgumentException("Task not found: " + cmd.taskId());
                }

                transitionStrategy.validateTransition(aggregate, cmd.newStatus(), cmd.actor(), cmd.actorRoles());

                TaskStatusChangedEvent event = TaskStatusChangedEvent.create(
                        cmd.taskId(),
                        cmd.newStatus(),
                        cmd.actor(),
                        aggregate.getVersion() + 1
                );
                eventStore.appendAndProject(event);
            } finally {
                // Always release Redis distributed lock via atomic Lua check
                distributedLock.release(redisKey, lockToken);
            }
        } finally {
            // Always release local JVM ReentrantLock
            localLock.unlock();
        }
    }
}
