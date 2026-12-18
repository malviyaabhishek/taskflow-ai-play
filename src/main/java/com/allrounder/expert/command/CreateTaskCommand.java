package com.allrounder.expert.command;

public record CreateTaskCommand(String title, String assignee, String actor) implements TaskCommand {}