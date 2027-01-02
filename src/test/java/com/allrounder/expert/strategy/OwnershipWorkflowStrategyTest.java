package com.allrounder.expert.strategy;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.domain.model.TaskAggregate;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class OwnershipWorkflowStrategyTest {
    private final OwnershipWorkflowStrategy strategy = new OwnershipWorkflowStrategy();

    @Test
    void permitsAssigneeToCompleteTask() {
        TaskAggregate task = taskAssignedTo("alex");

        assertDoesNotThrow(() ->
                strategy.validateTransition(task, "DONE", "alex", Set.of()));
    }

    @Test
    void permitsAdminToCompleteAnotherUsersTask() {
        TaskAggregate task = taskAssignedTo("alex");

        assertDoesNotThrow(() ->
                strategy.validateTransition(task, "DONE", "sam", Set.of("ROLE_ADMIN")));
    }

    @Test
    void deniesOtherUsersFromCompletingTask() {
        TaskAggregate task = taskAssignedTo("alex");

        assertThrows(AccessDeniedException.class, () ->
                strategy.validateTransition(task, "DONE", "sam", Set.of()));
    }

    @Test
    void rejectsUnknownStatusAndDirectDoneToTodoTransition() {
        TaskAggregate todoTask = taskAssignedTo("alex");
        TaskAggregate doneTask = TaskAggregate.rehydrate(List.of(
                TaskCreatedEvent.create(UUID.randomUUID(), "Task", "alex", "alex"),
                TaskStatusChangedEvent.create(UUID.randomUUID(), "DONE", "alex", 2)
        ));

        assertThrows(IllegalArgumentException.class, () ->
                strategy.validateTransition(todoTask, "BLOCKED", "alex", Set.of()));
        assertThrows(IllegalStateException.class, () ->
                strategy.validateTransition(doneTask, "TODO", "alex", Set.of()));
    }

    private TaskAggregate taskAssignedTo(String assignee) {
        return TaskAggregate.rehydrate(List.of(
                TaskCreatedEvent.create(UUID.randomUUID(), "Task", assignee, "creator")
        ));
    }
}
