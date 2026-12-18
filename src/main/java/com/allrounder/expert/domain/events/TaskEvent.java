package com.allrounder.expert.domain.events;

import java.time.Instant;
import java.util.UUID;

public sealed interface TaskEvent permits TaskCreatedEvent, TaskStatusChangedEvent {
    UUID eventId();
    UUID taskId();
    String actor();
    Instant occurredAt();
    long version();
}
