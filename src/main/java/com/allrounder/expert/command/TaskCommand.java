package com.allrounder.expert.command;

public sealed interface TaskCommand permits CreateTaskCommand, MoveTaskCommand {}
