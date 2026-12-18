package com.allrounder.expert.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface EventStoreRepository extends JpaRepository<StoredEventEntity, UUID> {
    List<StoredEventEntity> findByTaskIdOrderByVersionAsc(UUID taskId);

    List<StoredEventEntity>
        findByTaskIdAndVersionLessThanEqualOrderByVersionAsc(UUID taskId, long upToVersion);
}
