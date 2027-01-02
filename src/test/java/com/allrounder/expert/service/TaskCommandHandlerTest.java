package com.allrounder.expert.service;

import com.allrounder.expert.cache.config.lock.RedisDistributedLock;
import com.allrounder.expert.command.CreateTaskCommand;
import com.allrounder.expert.command.MoveTaskCommand;
import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.strategy.TaskTransitionStrategy;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class TaskCommandHandlerTest {
    private EventStoreService eventStore;
    private TaskTransitionStrategy transitionStrategy;
    private RedisDistributedLock distributedLock;
    private TaskCommandHandler handler;

    @BeforeEach
    void setUp() {
        eventStore = mock(EventStoreService.class);
        transitionStrategy = mock(TaskTransitionStrategy.class);
        distributedLock = mock(RedisDistributedLock.class);
        handler = new TaskCommandHandler(eventStore, transitionStrategy, distributedLock);
    }

    @Test
    void createCommandAppendsCreationEventAndReturnsItsTaskId() {
        UUID taskId = handler.handle(new CreateTaskCommand("Task", "alex", "sam"));

        assertNotNull(taskId);
        var captor = org.mockito.ArgumentCaptor.forClass(com.allrounder.expert.domain.events.TaskEvent.class);
        verify(eventStore).appendAndProject(captor.capture());
        TaskCreatedEvent event = assertInstanceOf(TaskCreatedEvent.class, captor.getValue());
        assertEquals(taskId, event.taskId());
        assertEquals("Task", event.title());
        assertEquals("alex", event.assignee());
        assertEquals("sam", event.actor());
        assertEquals(1, event.version());
    }

    @Test
    void moveCommandValidatesAndAppendsNextVersionThenReleasesLock() {
        UUID taskId = UUID.randomUUID();
        TaskAggregate aggregate = TaskAggregate.rehydrate(List.of(
                TaskCreatedEvent.create(taskId, "Task", "alex", "alex"),
                TaskStatusChangedEvent.create(taskId, "IN_PROGRESS", "alex", 2)));
        when(distributedLock.tryAcquire(anyString(), any(), any())).thenReturn("token");
        when(eventStore.loadAggregate(taskId)).thenReturn(aggregate);

        handler.handle(new MoveTaskCommand(taskId, "DONE", "alex", Set.of()));

        verify(transitionStrategy).validateTransition(aggregate, "DONE", "alex", Set.of());
        var captor = org.mockito.ArgumentCaptor.forClass(com.allrounder.expert.domain.events.TaskEvent.class);
        verify(eventStore).appendAndProject(captor.capture());
        TaskStatusChangedEvent event = assertInstanceOf(TaskStatusChangedEvent.class, captor.getValue());
        assertEquals(taskId, event.taskId());
        assertEquals("DONE", event.newStatus());
        assertEquals(3, event.version());
        verify(distributedLock).release("lock:task:" + taskId, "token");
    }

    @Test
    void moveCommandFailsWhenDistributedLockCannotBeAcquired() {
        UUID taskId = UUID.randomUUID();
        when(distributedLock.tryAcquire(anyString(), any(), any())).thenReturn(null);

        assertThrows(IllegalStateException.class, () ->
                handler.handle(new MoveTaskCommand(taskId, "DONE", "alex", Set.of())));

        verifyNoInteractions(eventStore, transitionStrategy);
        verify(distributedLock, never()).release(anyString(), anyString());
    }

    @Test
    void releasesDistributedLockWhenTaskDoesNotExist() {
        UUID taskId = UUID.randomUUID();
        when(distributedLock.tryAcquire(anyString(), any(), any())).thenReturn("token");
        when(eventStore.loadAggregate(taskId)).thenReturn(new TaskAggregate());

        assertThrows(IllegalArgumentException.class, () ->
                handler.handle(new MoveTaskCommand(taskId, "DONE", "alex", Set.of())));

        verify(distributedLock).release("lock:task:" + taskId, "token");
        verify(eventStore, never()).appendAndProject(any());
    }
}
