package com.allrounder.expert.service;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.persistence.StoredEventEntity;
import com.allrounder.expert.persistence.TaskProjectionEntity;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.UUID;

@Service
public class EventStoreService {

    private final EventStoreRepository eventRepo;
    private final TaskProjectionRepository projectionRepo;
    private final ObjectMapper objectMapper;
    private final ApplicationEventPublisher eventPublisher; // Observer pattern

    public EventStoreService(EventStoreRepository eventRepo,
                             TaskProjectionRepository projectionRepo,
                             ObjectMapper objectMapper,
                             ApplicationEventPublisher eventPublisher) {
        this.eventRepo = eventRepo;
        this.projectionRepo = projectionRepo;
        this.objectMapper = objectMapper;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    public void appendAndProject(TaskEvent event) {
        try {
            String jsonPayload = objectMapper.writeValueAsString(event);
            StoredEventEntity stored = new StoredEventEntity(
                    event.eventId(),
                    event.taskId(),
                    event.getClass().getSimpleName(),
                    event.actor(),
                    jsonPayload,
                    event.version(),
                    event.occurredAt()
            );
            eventRepo.save(stored);

            // Publishes to TaskProjector (@TransactionalEventListener AFTER_COMMIT), LiveMetricsRegistry, and SSE
            eventPublisher.publishEvent(event);

        } catch (Exception e) {
            throw new RuntimeException("Failed to persist event: " + event.eventId(), e);
        }
    }

    @Transactional(readOnly = true)
    public TaskAggregate loadAggregate(UUID taskId) {
        List<StoredEventEntity> history = eventRepo.findByTaskIdOrderByVersionAsc(taskId);
        List<TaskEvent> events = history.stream().map(this::deserialize).toList();
        return TaskAggregate.rehydrate(events);
    }

    @Cacheable(value = "task_replays", key = "#taskId.toString() + ':v' + #upToVersion")
    @Transactional(readOnly = true)
    public TaskAggregate loadAggregateAtVersion(UUID taskId, long upToVersion) {
        List<StoredEventEntity> history = eventRepo
                .findByTaskIdAndVersionLessThanEqualOrderByVersionAsc(taskId, upToVersion);
        List<TaskEvent> events = history.stream().map(this::deserialize).toList();
        return TaskAggregate.rehydrate(events);
    }

    private void updateProjection(TaskEvent event) {
        switch (event) {
            case TaskCreatedEvent e -> projectionRepo.save(
                    new TaskProjectionEntity(e.taskId(), e.title(), e.assignee(), "TODO", e.occurredAt())
            );
            case TaskStatusChangedEvent e -> {
                TaskProjectionEntity entity = projectionRepo.findById(e.taskId())
                        .orElseThrow(() -> new IllegalStateException("Task projection missing"));
                entity.setStatus(e.newStatus());
                projectionRepo.save(entity);
            }
        }
    }

    private TaskEvent deserialize(StoredEventEntity entity) {
        try {
            return switch (entity.getEventType()) {
                case "TaskCreatedEvent" -> objectMapper.readValue(entity.getPayload(), TaskCreatedEvent.class);
                case "TaskStatusChangedEvent" -> objectMapper.readValue(entity.getPayload(), TaskStatusChangedEvent.class);
                default -> throw new IllegalArgumentException("Unknown event type: " + entity.getEventType());
            };
        } catch (Exception e) {
            throw new RuntimeException("Failed to deserialize event", e);
        }
    }
}