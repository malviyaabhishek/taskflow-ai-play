package com.allrounder.expert.api;

import com.allrounder.expert.command.CreateTaskCommand;
import com.allrounder.expert.matrics.LiveMetricsRegistry;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import com.allrounder.expert.service.EventStoreService;
import com.allrounder.expert.service.TaskCommandHandler;
import com.allrounder.expert.service.TaskProjector;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class TaskControllerTest {
    private TaskCommandHandler commandHandler;
    private TaskController controller;

    @BeforeEach
    void setUp() {
        commandHandler = mock(TaskCommandHandler.class);
        controller = new TaskController(
                commandHandler,
                mock(TaskProjectionRepository.class),
                mock(EventStoreRepository.class),
                mock(LiveMetricsRegistry.class),
                mock(EventStoreService.class),
                mock(TaskProjector.class));
    }

    @Test
    void createTaskDefaultsAssigneeToAuthenticatedUsername() {
        Jwt jwt = mock(Jwt.class);
        UUID taskId = UUID.randomUUID();
        when(jwt.getClaimAsString("preferred_username")).thenReturn("alex");
        when(commandHandler.handle(any(CreateTaskCommand.class))).thenReturn(taskId);

        var response = controller.createTask(new TaskController.CreateTaskRequest("Task", "  "), jwt);

        assertEquals(taskId, response.getBody().get("taskId"));
        verify(commandHandler).handle(new CreateTaskCommand("Task", "alex", "alex"));
    }

    @Test
    void createTaskFallsBackToEmailWhenUsernameIsAbsent() {
        Jwt jwt = mock(Jwt.class);
        when(jwt.getClaimAsString("preferred_username")).thenReturn(null);
        when(jwt.getClaimAsString("email")).thenReturn("alex@example.test");
        when(commandHandler.handle(any(CreateTaskCommand.class))).thenReturn(UUID.randomUUID());

        controller.createTask(new TaskController.CreateTaskRequest("Task", null), jwt);

        verify(commandHandler).handle(new CreateTaskCommand(
                "Task", "alex@example.test", "alex@example.test"));
    }
}
