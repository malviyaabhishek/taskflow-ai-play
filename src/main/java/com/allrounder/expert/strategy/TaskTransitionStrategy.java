package com.allrounder.expert.strategy;

import com.allrounder.expert.domain.model.TaskAggregate;
import org.springframework.stereotype.Component;

import java.util.Set;

import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import java.util.Set;

public interface TaskTransitionStrategy {
    void validateTransition(TaskAggregate currentTask, String targetStatus, String actor, Set<String> roles);
}
