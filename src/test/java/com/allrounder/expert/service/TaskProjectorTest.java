package com.allrounder.expert.service;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.persistence.StoredEventEntity;
import com.allrounder.expert.persistence.TaskProjectionEntity;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class TaskProjectorTest {
    private TaskProjectionRepository projectionRepository;
    private EventStoreRepository eventRepository;
    private ObjectMapper objectMapper;
    private TaskProjector projector;

    @BeforeEach
    void setUp() {
        projectionRepository = mock(TaskProjectionRepository.class);
        eventRepository = mock(EventStoreRepository.class);
        objectMapper = mock(ObjectMapper.class);
        projector = new TaskProjector(projectionRepository, eventRepository, objectMapper);
    }

    @Test
    void appliesCreateAndStatusEventsToReadModel() {
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.now();
        TaskCreatedEvent created = new TaskCreatedEvent(
                UUID.randomUUID(), taskId, "Task", "alex", "alex", now, 1);
        TaskProjectionEntity projection = new TaskProjectionEntity(taskId, "Task", "alex", "TODO", now);
        TaskStatusChangedEvent changed = new TaskStatusChangedEvent(
                UUID.randomUUID(), taskId, "DONE", "alex", now.plusSeconds(1), 2);
        when(projectionRepository.findById(taskId)).thenReturn(Optional.of(projection));

        projector.applyEventFromKafka(created);
        projector.applyEventFromKafka(changed);

        TaskProjectionEntity createdProjection = savedProjections().getFirst();
        assertEquals(taskId, createdProjection.getId());
        assertEquals("TODO", createdProjection.getStatus());
        assertEquals("DONE", projection.getStatus());
        verify(projectionRepository, times(2)).save(any(TaskProjectionEntity.class));
    }

    @Test
    void rebuildDeletesOldProjectionAndReplaysStoredEvents() throws Exception {
        UUID taskId = UUID.randomUUID();
        Instant now = Instant.now();
        TaskCreatedEvent created = new TaskCreatedEvent(
                UUID.randomUUID(), taskId, "Task", "alex", "alex", now, 1);
        TaskStatusChangedEvent changed = new TaskStatusChangedEvent(
                UUID.randomUUID(), taskId, "IN_PROGRESS", "alex", now.plusSeconds(1), 2);
        StoredEventEntity createRow = stored(created, "TaskCreatedEvent", "created-json");
        StoredEventEntity changedRow = stored(changed, "TaskStatusChangedEvent", "changed-json");
        when(eventRepository.findAll(any(Sort.class))).thenReturn(List.of(createRow, changedRow));
        when(objectMapper.readValue("created-json", TaskCreatedEvent.class)).thenReturn(created);
        when(objectMapper.readValue("changed-json", TaskStatusChangedEvent.class)).thenReturn(changed);
        TaskProjectionEntity projection = new TaskProjectionEntity(taskId, "Task", "alex", "TODO", now);
        when(projectionRepository.findById(taskId)).thenReturn(Optional.of(projection));

        int replayed = projector.rebuildAllProjections();

        assertEquals(2, replayed);
        assertEquals("IN_PROGRESS", projection.getStatus());
        verify(projectionRepository).deleteAllInBatch();
        verify(eventRepository).findAll(any(Sort.class));
    }

    @Test
    void statusEventWithoutExistingProjectionFailsClearly() {
        UUID taskId = UUID.randomUUID();
        TaskStatusChangedEvent changed = TaskStatusChangedEvent.create(taskId, "DONE", "alex", 2);
        when(projectionRepository.findById(taskId)).thenReturn(Optional.empty());

        assertThrows(IllegalStateException.class, () -> projector.applyEventFromKafka(changed));
    }

    private List<TaskProjectionEntity> savedProjections() {
        var captor = org.mockito.ArgumentCaptor.forClass(TaskProjectionEntity.class);
        verify(projectionRepository, times(2)).save(captor.capture());
        return captor.getAllValues();
    }

    private StoredEventEntity stored(Object event, String eventType, String payload) {
        if (event instanceof TaskCreatedEvent created) {
            return new StoredEventEntity(created.eventId(), created.taskId(), eventType,
                    created.actor(), payload, created.version(), created.occurredAt());
        }
        TaskStatusChangedEvent changed = (TaskStatusChangedEvent) event;
        return new StoredEventEntity(changed.eventId(), changed.taskId(), eventType,
                changed.actor(), payload, changed.version(), changed.occurredAt());
    }
}
