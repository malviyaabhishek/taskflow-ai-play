package com.allrounder.expert.persistence;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface TaskProjectionRepository extends JpaRepository<TaskProjectionEntity, UUID> {
    List<TaskProjectionEntity> findByStatus(String status);
}
