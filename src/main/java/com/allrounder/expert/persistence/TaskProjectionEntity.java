package com.allrounder.expert.persistence;

import jakarta.persistence.*;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "task_projections")
public class TaskProjectionEntity {

    @Id
    private UUID id;
    private String title;
    private String assignee;
    private String status;
    private java.time.Instant createdAt;

    @Version // Optimistic Locking: throws OptimisticLockException on concurrent modification
    private long version;

    protected TaskProjectionEntity() {}

    public TaskProjectionEntity(UUID id, String title, String assignee, String status, java.time.Instant createdAt) {
        this.id = id;
        this.title = title;
        this.assignee = assignee;
        this.status = status;
        this.createdAt = createdAt;
    }

    // Getters & Setters
    public UUID getId() { return id; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getAssignee() { return assignee; }
    public void setAssignee(String assignee) { this.assignee = assignee; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public long getVersion() { return version; }
    public void setCreatedAt(java.time.Instant createdAt) { this.createdAt = createdAt; }
    public Instant getCreatedAt() { return createdAt; }
}