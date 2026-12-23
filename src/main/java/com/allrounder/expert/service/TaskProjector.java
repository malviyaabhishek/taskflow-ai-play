package com.allrounder.expert.service;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.persistence.StoredEventEntity;
import com.allrounder.expert.persistence.TaskProjectionEntity;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Sort;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

@Service
public class TaskProjector {

    private final TaskProjectionRepository projectionRepo;
    private final EventStoreRepository eventStoreRepo;
    private final ObjectMapper objectMapper;

    public TaskProjector(TaskProjectionRepository projectionRepo,
                         EventStoreRepository eventStoreRepo,
                         ObjectMapper objectMapper) {
        this.projectionRepo = projectionRepo;
        this.eventStoreRepo = eventStoreRepo;
        this.objectMapper = objectMapper;
    }

    @Async("projectionExecutor")
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    @CacheEvict(value = "tasks_board", key = "'all'")
    public void onEventCommitted(TaskEvent event) {
        applyToReadModel(event);
    }

    @Transactional
    @CacheEvict(value = "tasks_board", key = "'all'")
    public int rebuildAllProjections() {
        // 1. Wipe the entire Read Model table
        projectionRepo.deleteAllInBatch();

        // 2. Fetch every historical event in chronological/version order
        List<StoredEventEntity> allEvents = eventStoreRepo.findAll(
                Sort.by(Sort.Direction.ASC, "occurredAt", "version")
        );

        // 3. Replay every event into a fresh Read Model
        for (StoredEventEntity stored : allEvents) {
            TaskEvent event = deserialize(stored);
            applyToReadModel(event);
        }
        return allEvents.size();
    }

    private void applyToReadModel(TaskEvent event) {
        switch (event) {
            case TaskCreatedEvent e -> projectionRepo.save(
                    new TaskProjectionEntity(e.taskId(), e.title(), e.assignee(), "TODO", e.occurredAt())
            );
            case TaskStatusChangedEvent e -> {
                TaskProjectionEntity entity = projectionRepo.findById(e.taskId())
                        .orElseThrow(() -> new IllegalStateException("Task projection missing for " + e.taskId()));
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
            throw new RuntimeException("Failed to deserialize event during rebuild", e);
        }
    }

    @Transactional
    @org.springframework.cache.annotation.CacheEvict(value = "tasks_board", key = "'all'")
    public void applyEventFromKafka(TaskEvent event) {
        applyToReadModel(event);
    }
}
