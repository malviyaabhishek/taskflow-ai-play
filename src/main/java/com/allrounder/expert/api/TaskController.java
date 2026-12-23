package com.allrounder.expert.api;

import com.allrounder.expert.command.CreateTaskCommand;
import com.allrounder.expert.command.MoveTaskCommand;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.matrics.LiveMetricsRegistry;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.persistence.StoredEventEntity;
import com.allrounder.expert.persistence.TaskProjectionEntity;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import com.allrounder.expert.service.EventStoreService;
import com.allrounder.expert.service.TaskCommandHandler;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.service.TaskProjector;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    private final TaskCommandHandler commandHandler;
    private final TaskProjectionRepository projectionRepo;
    private final EventStoreRepository eventStoreRepo;
    private final LiveMetricsRegistry metricsRegistry;
    private final EventStoreService eventStoreService;
    private final TaskProjector taskProjector;

    public TaskController(TaskCommandHandler commandHandler,
                          TaskProjectionRepository projectionRepo,
                          EventStoreRepository eventStoreRepo,
                          LiveMetricsRegistry metricsRegistry,
                          EventStoreService eventStoreService,
                          TaskProjector taskProjector) {
        this.commandHandler = commandHandler;
        this.projectionRepo = projectionRepo;
        this.eventStoreRepo = eventStoreRepo;
        this.metricsRegistry = metricsRegistry;
        this.eventStoreService = eventStoreService;
        this.taskProjector = taskProjector;
    }

    // --- COMMANDS (Write Side) ---

    @PostMapping
    public ResponseEntity<Map<String, UUID>> createTask(@RequestBody CreateTaskRequest req,
                                                        @AuthenticationPrincipal Jwt jwt) {
        String actor = extractUsername(jwt);
        String assignee = (req.assignee() != null && !req.assignee().isBlank()) ? req.assignee() : actor;
        UUID taskId = commandHandler.handle(new CreateTaskCommand(req.title(), assignee, actor));
        return ResponseEntity.ok(Map.of("taskId", taskId));
    }

    @PatchMapping("/{taskId}/status")
    public ResponseEntity<Void> moveTask(@PathVariable UUID taskId,
                                         @RequestBody MoveTaskRequest req,
                                         @AuthenticationPrincipal Jwt jwt,
                                         org.springframework.security.core.Authentication auth) {
        String actor = extractUsername(jwt);
        Set<String> roles = auth.getAuthorities().stream()
                .map(org.springframework.security.core.GrantedAuthority::getAuthority)
                .collect(java.util.stream.Collectors.toSet());

        commandHandler.handle(new MoveTaskCommand(taskId, req.status(), actor, roles));
        return ResponseEntity.ok().build();
    }

    @PostMapping("/metrics/reset")
    @PreAuthorize("hasRole('ADMIN')") // Requires 'admin' realm role in Keycloak JWT
    public ResponseEntity<Void> resetMetrics() {
        metricsRegistry.resetMetrics();
        return ResponseEntity.ok().build();
    }

    @PostMapping("/projections/rebuild")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> rebuildProjections() {
        int replayedCount = taskProjector.rebuildAllProjections();
        return ResponseEntity.ok(Map.of(
                "status", "REBUILT",
                "eventsReplayed", replayedCount
        ));
    }

    // --- QUERIES (Read Side) ---

    @Cacheable(value = "tasks_board", key = "'all'")
    @GetMapping
    public List<TaskProjectionEntity> getAllTasks() {
        return projectionRepo.findAll();
    }

    @GetMapping("/{taskId}/events")
    public List<StoredEventEntity> getTaskEventHistory(@PathVariable UUID taskId) {
        return eventStoreRepo.findByTaskIdOrderByVersionAsc(taskId);
    }

    @GetMapping("/metrics")
    public LiveMetricsRegistry.MetricsSnapshot getMetrics() {
        return metricsRegistry.getSnapshot();
    }

    @GetMapping("/{taskId}/replay")
    public ResponseEntity<TaskSnapshotResponse> replayTask(
            @PathVariable UUID taskId,
            @RequestParam long upToVersion) {
        TaskAggregate historical = eventStoreService.loadAggregateAtVersion(taskId, upToVersion);
        if (historical.getId() == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(new TaskSnapshotResponse(
                historical.getId(),
                historical.getTitle(),
                historical.getAssignee(),
                historical.getStatus(),
                historical.getVersion()
        ));
    }

    private String extractUsername(Jwt jwt) {
        String username = jwt.getClaimAsString("preferred_username");
        if (username != null && !username.isBlank()) {
            return username;
        }
        String email = jwt.getClaimAsString("email");
        if (email != null && !email.isBlank()) {
            return email;
        }
        return jwt.getSubject(); // Always present in OIDC tokens
    }

    // Add this record alongside CreateTaskRequest / MoveTaskRequest in TaskController
    public record TaskSnapshotResponse(UUID id, String title, String assignee, String status, long version) {}

    // Request DTOs
    public record CreateTaskRequest(String title, String assignee) {}
    public record MoveTaskRequest(String status) {}
}

