package com.allrounder.expert.domain.model;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;

import java.util.List;
import java.util.UUID;

public class TaskAggregate {
    private UUID id;
    private String title;
    private String assignee;
    private String status;
    private long version = 0;

    // Rebuilds state by replaying historical events (Event Sourcing core)
    public static TaskAggregate rehydrate(List<TaskEvent> history) {
        TaskAggregate aggregate = new TaskAggregate();
        for (TaskEvent event : history) {
            aggregate.apply(event);
        }
        return aggregate;
    }

    public void apply(TaskEvent event) {
        switch (event) {
            case TaskCreatedEvent e -> {
                this.id = e.taskId();
                this.title = e.title();
                this.assignee = e.assignee();
                this.status = "TODO";
                this.version = e.version();
            }
            case TaskStatusChangedEvent e -> {
                this.status = e.newStatus();
                this.version = e.version();
            }
        }
    }

    // Getters
    public UUID getId() { return id; }
    public String getTitle() { return title; }
    public String getAssignee() { return assignee; }
    public String getStatus() { return status; }
    public long getVersion() { return version; }
}
