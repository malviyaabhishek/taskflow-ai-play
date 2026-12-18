package com.allrounder.expert.persistence;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "event_store", uniqueConstraints = {
        @UniqueConstraint(name = "uk_task_version", columnNames = {"taskId", "version"})
})
public class StoredEventEntity {

    @Id
    private UUID eventId;

    @Column(nullable = false)
    private UUID taskId;

    @Column(nullable = false)
    private String eventType;

    private String actor; // <-- 1. Add actor column

    @Column(nullable = false, columnDefinition = "TEXT")
    private String payload;

    @Column(nullable = false)
    private long version;

    @Column(nullable = false)
    private Instant occurredAt;

    protected StoredEventEntity() {}

    // 2. Update constructor to accept actor
    public StoredEventEntity(UUID eventId, UUID taskId, String eventType, String actor, String payload, long version, Instant occurredAt) {
        this.eventId = eventId;
        this.taskId = taskId;
        this.eventType = eventType;
        this.actor = actor;
        this.payload = payload;
        this.version = version;
        this.occurredAt = occurredAt;
    }

    // Getters
    public UUID getEventId() { return eventId; }
    public UUID getTaskId() { return taskId; }
    public String getEventType() { return eventType; }
    public String getActor() { return actor; } // <-- 3. Add getActor()
    public String getPayload() { return payload; }
    public long getVersion() { return version; }
    public Instant getOccurredAt() { return occurredAt; }
}