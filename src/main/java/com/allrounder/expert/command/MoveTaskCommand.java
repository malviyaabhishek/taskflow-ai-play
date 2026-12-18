package com.allrounder.expert.command;

import java.util.Set;
import java.util.UUID;

public record MoveTaskCommand(
        UUID taskId,
        String newStatus,
        String actor,
        Set<String> actorRoles
) implements TaskCommand {}