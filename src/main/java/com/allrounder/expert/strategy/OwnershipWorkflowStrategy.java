package com.allrounder.expert.strategy;

import com.allrounder.expert.domain.model.TaskAggregate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

import java.util.Set;

@Component
class OwnershipWorkflowStrategy implements TaskTransitionStrategy {
    private static final Set<String> VALID_STATUSES = Set.of("TODO", "IN_PROGRESS", "DONE");

    @Override
    public void validateTransition(TaskAggregate currentTask, String targetStatus, String actor, Set<String> roles) {
        if (!VALID_STATUSES.contains(targetStatus)) {
            throw new IllegalArgumentException("Invalid status: " + targetStatus);
        }
        if ("DONE".equals(currentTask.getStatus()) && "TODO".equals(targetStatus)) {
            throw new IllegalStateException("Cannot move a DONE task directly back to TODO");
        }
        // Fine-grained domain authorization: only assignee or ADMIN can complete a task
        if ("DONE".equals(targetStatus)) {
            boolean isAssignee = currentTask.getAssignee() != null && currentTask.getAssignee().equals(actor);
            boolean isAdmin = roles != null && roles.contains("ROLE_ADMIN");
            if (!isAssignee && !isAdmin) {
                throw new AccessDeniedException("Only the task assignee (" + currentTask.getAssignee() + ") or an ADMIN can complete this task");
            }
        }
    }
}
