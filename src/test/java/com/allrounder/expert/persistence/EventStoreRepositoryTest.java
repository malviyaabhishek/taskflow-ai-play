package com.allrounder.expert.persistence;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

@DataJpaTest
class EventStoreRepositoryTest {
    @Autowired
    private EventStoreRepository eventStoreRepository;

    @Autowired
    private TaskProjectionRepository taskProjectionRepository;

    @Test
    void eventQueriesReturnTaskHistoryInVersionOrderAndRespectUpperBound() {
        UUID taskId = UUID.randomUUID();
        eventStoreRepository.saveAll(List.of(
                stored(taskId, 2),
                stored(taskId, 1),
                stored(UUID.randomUUID(), 1)));
        eventStoreRepository.flush();

        List<StoredEventEntity> history = eventStoreRepository.findByTaskIdOrderByVersionAsc(taskId);
        List<StoredEventEntity> throughFirstVersion =
                eventStoreRepository.findByTaskIdAndVersionLessThanEqualOrderByVersionAsc(taskId, 1);

        assertEquals(List.of(1L, 2L), history.stream().map(StoredEventEntity::getVersion).toList());
        assertEquals(List.of(1L), throughFirstVersion.stream().map(StoredEventEntity::getVersion).toList());
    }

    @Test
    void projectionRepositoryFiltersByStatus() {
        taskProjectionRepository.save(new TaskProjectionEntity(
                UUID.randomUUID(), "One", "alex", "TODO", Instant.now()));
        taskProjectionRepository.save(new TaskProjectionEntity(
                UUID.randomUUID(), "Two", "sam", "DONE", Instant.now()));
        taskProjectionRepository.flush();

        List<TaskProjectionEntity> todoTasks = taskProjectionRepository.findByStatus("TODO");

        assertEquals(1, todoTasks.size());
        assertEquals("One", todoTasks.getFirst().getTitle());
    }

    private StoredEventEntity stored(UUID taskId, long version) {
        return new StoredEventEntity(
                UUID.randomUUID(), taskId, "TaskCreatedEvent", "tester", "{}", version, Instant.now());
    }
}
