package com.allrounder.expert.domain.model;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class TaskAggregateTest {

    @Test
    void rehydrateReplaysCreationAndStatusEventsInOrder() {
        UUID taskId = UUID.randomUUID();
        Instant occurredAt = Instant.parse("2025-01-01T10:00:00Z");
        TaskEvent created = new TaskCreatedEvent(
                UUID.randomUUID(), taskId, "Write tests", "alex", "alex", occurredAt, 1
        );
        TaskEvent moved = new TaskStatusChangedEvent(
                UUID.randomUUID(), taskId, "IN_PROGRESS", "alex", occurredAt.plusSeconds(1), 2
        );

        TaskAggregate aggregate = TaskAggregate.rehydrate(List.of(created, moved));

        assertEquals(taskId, aggregate.getId());
        assertEquals("Write tests", aggregate.getTitle());
        assertEquals("alex", aggregate.getAssignee());
        assertEquals("IN_PROGRESS", aggregate.getStatus());
        assertEquals(2, aggregate.getVersion());
    }

    @Test
    void rehydrateWithNoEventsReturnsAnEmptyAggregate() {
        TaskAggregate aggregate = TaskAggregate.rehydrate(List.of());

        assertNull(aggregate.getId());
        assertNull(aggregate.getStatus());
        assertEquals(0, aggregate.getVersion());
    }
}
