package com.allrounder.expert.domain.events;

import java.time.Instant;
import java.util.UUID;

public record TaskCreatedEvent(
        UUID eventId,
        UUID taskId,
        String title,
        String assignee,
        String actor,
        Instant occurredAt,
        long version
) implements TaskEvent {
    public static TaskCreatedEvent create(UUID taskId, String title, String assignee, String actor) {
        return new TaskCreatedEvent(UUID.randomUUID(), taskId, title, assignee, actor, Instant.now(), 1L);
    }
}