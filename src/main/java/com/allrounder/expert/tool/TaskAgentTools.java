package com.allrounder.expert.tool;

import com.allrounder.expert.command.CreateTaskCommand;
import com.allrounder.expert.command.MoveTaskCommand;
import com.allrounder.expert.persistence.TaskProjectionEntity;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import com.allrounder.expert.service.TaskCommandHandler;
import lombok.AllArgsConstructor;
import org.springframework.ai.chat.model.ToolContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;
import java.util.UUID;

@AllArgsConstructor
@Component
public class TaskAgentTools {

    private final TaskCommandHandler taskCommandHandler;
    private final TaskProjectionRepository taskProjectionRepository;

    @Tool(
            name = "list_tasks",
            description = "List all current tasks on the Kanban board along with their IDs, titles, assignees, and statuses (TODO, IN_PROGRESS, DONE)."
    )
    public String listCurrentTasks() {
        String today = java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString();
        var tasks = taskProjectionRepository.findAll().stream()
                .map(entity ->
                        new TaskSummary(entity.getId().toString(), entity.getTitle(),
                                entity.getAssignee(), entity.getStatus(),
                                entity.getCreatedAt() != null ? entity.getCreatedAt().toString() : "unknown"))
                .toList();
        return "Today's UTC Date: " + today + "\nTasks: " + tasks;
    }

    @Tool(description = "Create a new task on the Kanban board in TODO status. Returns the created task ID.")
    public String createTask(
            @ToolParam(description = "Short, clear title of the task") String title,
            @ToolParam(description = "Username of the assignee (defaults to current user if omitted)") String assignee,
            ToolContext toolContext) {

        String caller = resolveCaller(toolContext);//(String) toolContext.getContext().getOrDefault("username", "unknown");
        String effectiveAssignee = (assignee == null || assignee.isBlank()) ? caller : assignee;
        String auditActor = "ai-agent(for:@" + caller + ")";

        UUID taskId = taskCommandHandler.handle(new CreateTaskCommand(title, effectiveAssignee, auditActor));
        return "Created task '" + title + "' (id=" + taskId + ", assignee=" + effectiveAssignee + ")";
    }

    @Tool(description = "Move an existing task to a new status: TODO, IN_PROGRESS, or DONE.")
    public String moveTaskStatus(
            @ToolParam(description = "The exact UUID of the task to move") String taskId,
            @ToolParam(description = "Target status: TODO, IN_PROGRESS, or DONE") String newStatus,
            ToolContext toolContext) {

        String caller = resolveCaller(toolContext);//(String) toolContext.getContext().getOrDefault("username", "unknown");
        @SuppressWarnings("unchecked")
        Set<String> roles = (Set<String>) toolContext.getContext().getOrDefault("roles", Set.of());
        String auditActor = "ai-agent(for:@" + caller + ")";

        // Normalize status (e.g., "in progress" or "in_progress" -> "IN_PROGRESS")
        String normalizedStatus = newStatus.trim().toUpperCase().replace(" ", "_");

        try {
            UUID parsedId = resolveTaskId(taskId.trim());
            taskCommandHandler.handle(new MoveTaskCommand(parsedId, normalizedStatus, auditActor, roles));
            return "Successfully moved task " + parsedId + " to " + normalizedStatus;
        } catch (Exception e) {
            return "Failed to move task '" + taskId + "': " + e.getMessage();
        }
    }

    @Tool(description = "Move ALL tasks whose title contains a given keyword to a target status (TODO, IN_PROGRESS, or DONE).")
    public String moveMatchingTasks(
            @ToolParam(description = "Keyword to match in task titles (e.g., 'Redis Locks')") String titleKeyword,
            @ToolParam(description = "Target status: TODO, IN_PROGRESS, or DONE") String newStatus,
            ToolContext toolContext) {

        String caller = resolveCaller(toolContext);//(String) toolContext.getContext().getOrDefault("username", "unknown");
        @SuppressWarnings("unchecked")
        Set<String> roles = (Set<String>) toolContext.getContext().getOrDefault("roles", Set.of());
        String auditActor = "ai-agent(for:@" + caller + ")";
        String normalizedStatus = newStatus.trim().toUpperCase().replace(" ", "_");

        List<TaskProjectionEntity> matches = taskProjectionRepository.findAll().stream()
                .filter(t -> t.getTitle().toLowerCase().contains(titleKeyword.toLowerCase()))
                .toList();

        if (matches.isEmpty()) {
            return "No tasks found containing '" + titleKeyword + "'";
        }

        int moved = 0;
        for (TaskProjectionEntity task : matches) {
            taskCommandHandler.handle(new MoveTaskCommand(task.getId(), normalizedStatus, auditActor, roles));
            moved++;
        }
        return "Moved " + moved + " task(s) matching '" + titleKeyword + "' to " + normalizedStatus;
    }

    private UUID resolveTaskId(String idOrTitle) {
        try {
            return UUID.fromString(idOrTitle);
        } catch (IllegalArgumentException ex) {
            var allTasks = taskProjectionRepository.findAll();

            // 1. Try exact title match first
            var exact = allTasks.stream()
                    .filter(t -> t.getTitle().equalsIgnoreCase(idOrTitle))
                    .map(TaskProjectionEntity::getId)
                    .findFirst();
            return exact.orElseGet(() -> allTasks.stream()
                    .filter(t -> t.getTitle().toLowerCase().contains(idOrTitle.toLowerCase()))
                    .map(TaskProjectionEntity::getId)
                    .findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("No task found matching: '" + idOrTitle + "'")));

            // 2. Fallback to partial/substring match (e.g. "Test Redis Locks" matches "Test Redis Locks 1")
        }
    }

    private String resolveCaller(ToolContext toolContext) {
        if (toolContext != null && toolContext.getContext() != null) {
            return (String) toolContext.getContext().getOrDefault("username", "mcp-client");
        }
        return "mcp-client";
    }

    @SuppressWarnings("unchecked")
    private Set<String> resolveRoles(ToolContext toolContext) {
        if (toolContext != null && toolContext.getContext() != null) {
            return (Set<String>) toolContext.getContext().getOrDefault("roles", Set.of("ROLE_ADMIN"));
        }
        return Set.of("ROLE_ADMIN");
    }


    public record TaskSummary(String id, String title, String assignee, String status, String createdAt) {}

}
