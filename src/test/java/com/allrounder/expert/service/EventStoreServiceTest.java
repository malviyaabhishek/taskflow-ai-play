package com.allrounder.expert.service;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.persistence.StoredEventEntity;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class EventStoreServiceTest {
    private EventStoreRepository eventRepository;
    private ObjectMapper objectMapper;
    private ApplicationEventPublisher eventPublisher;
    private EventStoreService service;

    @BeforeEach
    void setUp() {
        eventRepository = mock(EventStoreRepository.class);
        objectMapper = mock(ObjectMapper.class);
        eventPublisher = mock(ApplicationEventPublisher.class);
        service = new EventStoreService(
                eventRepository, mock(TaskProjectionRepository.class), objectMapper, eventPublisher);
    }

    @Test
    void appendPersistsEventAndPublishesIt() throws Exception {
        UUID taskId = UUID.randomUUID();
        TaskCreatedEvent event = new TaskCreatedEvent(
                UUID.randomUUID(), taskId, "Write tests", "alex", "sam",
                Instant.parse("2025-01-01T10:00:00Z"), 1);
        when(objectMapper.writeValueAsString(event)).thenReturn("{\"title\":\"Write tests\"}");

        service.appendAndProject(event);

        verify(eventRepository).save(any(StoredEventEntity.class));
        verify(eventPublisher).publishEvent(event);
    }

    @Test
    void appendReportsSerializationFailureWithoutPersistingOrPublishing() throws Exception {
        TaskCreatedEvent event = TaskCreatedEvent.create(UUID.randomUUID(), "Task", "alex", "alex");
        when(objectMapper.writeValueAsString(event)).thenThrow(new IllegalStateException("serialization failed"));

        RuntimeException failure = assertThrows(RuntimeException.class, () -> service.appendAndProject(event));

        assertEquals("Failed to persist event: " + event.eventId(), failure.getMessage());
        verifyNoInteractions(eventRepository, eventPublisher);
    }

    @Test
    void loadAggregateReplaysEventsInRepositoryOrder() throws Exception {
        UUID taskId = UUID.randomUUID();
        TaskCreatedEvent created = new TaskCreatedEvent(
                UUID.randomUUID(), taskId, "Write tests", "alex", "alex", Instant.now(), 1);
        TaskStatusChangedEvent moved = new TaskStatusChangedEvent(
                UUID.randomUUID(), taskId, "DONE", "alex", Instant.now(), 2);
        when(eventRepository.findByTaskIdOrderByVersionAsc(taskId)).thenReturn(List.of(
                stored(created, "TaskCreatedEvent", "created-json"),
                stored(moved, "TaskStatusChangedEvent", "moved-json")));
        when(objectMapper.readValue("created-json", TaskCreatedEvent.class)).thenReturn(created);
        when(objectMapper.readValue("moved-json", TaskStatusChangedEvent.class)).thenReturn(moved);

        TaskAggregate aggregate = service.loadAggregate(taskId);

        assertEquals(taskId, aggregate.getId());
        assertEquals("DONE", aggregate.getStatus());
        assertEquals(2, aggregate.getVersion());
    }

    @Test
    void loadAggregateAtVersionUsesVersionBoundedHistory() throws Exception {
        UUID taskId = UUID.randomUUID();
        TaskCreatedEvent created = TaskCreatedEvent.create(taskId, "Task", "alex", "alex");
        when(eventRepository.findByTaskIdAndVersionLessThanEqualOrderByVersionAsc(taskId, 1))
                .thenReturn(List.of(stored(created, "TaskCreatedEvent", "created-json")));
        when(objectMapper.readValue("created-json", TaskCreatedEvent.class)).thenReturn(created);

        TaskAggregate aggregate = service.loadAggregateAtVersion(taskId, 1);

        assertEquals("TODO", aggregate.getStatus());
        assertEquals(1, aggregate.getVersion());
        verify(eventRepository).findByTaskIdAndVersionLessThanEqualOrderByVersionAsc(taskId, 1);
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
