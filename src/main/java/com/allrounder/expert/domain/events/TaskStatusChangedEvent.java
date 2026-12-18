package com.allrounder.expert.domain.events;

import java.time.Instant;
import java.util.UUID;

public record TaskStatusChangedEvent(
        UUID eventId,
        UUID taskId,
        String newStatus,
        String actor,
        Instant occurredAt,
        long version
) implements TaskEvent {
    public static TaskStatusChangedEvent create(UUID taskId, String newStatus, String actor, long nextVersion) {
        return new TaskStatusChangedEvent(UUID.randomUUID(), taskId, newStatus, actor, Instant.now(), nextVersion);
    }
}