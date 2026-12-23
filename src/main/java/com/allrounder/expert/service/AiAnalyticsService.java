package com.allrounder.expert.service;

import com.allrounder.expert.matrics.LiveMetricsRegistry;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.persistence.StoredEventEntity;
import com.allrounder.expert.persistence.TaskProjectionRepository;
import com.allrounder.expert.tool.TaskAgentTools;
import lombok.AllArgsConstructor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class AiAnalyticsService {

    private final ChatClient chatClient;
    private final EventStoreRepository eventStoreRepo;
    private final TaskProjectionRepository projectionRepo;
    private final LiveMetricsRegistry metricsRegistry;
    private final TaskAgentTools taskAgentTools;

    public AiAnalyticsService(ChatClient.Builder chatClientBuilder,
                              EventStoreRepository eventStoreRepo,
                              TaskProjectionRepository projectionRepo,
                              LiveMetricsRegistry metricsRegistry,
                              TaskAgentTools taskAgentTools) {
        this.chatClient = chatClientBuilder.build();
        this.eventStoreRepo = eventStoreRepo;
        this.projectionRepo = projectionRepo;
        this.metricsRegistry = metricsRegistry;
        this.taskAgentTools = taskAgentTools;
    }

    public Flux<String> streamAnalytics(String persona) {
        // 1. Retrieve recent events & current projections as grounded RAG context
        List<StoredEventEntity> recentEvents = eventStoreRepo
                .findAll(PageRequest.of(0, 25, Sort.by(Sort.Direction.DESC, "occurredAt")))
                .getContent();

        String eventTimeline = recentEvents.stream()
                .map(e -> String.format("- [%s] %s by @%s (v%d): %s",
                        e.getOccurredAt(), e.getEventType(), e.getActor(), e.getVersion(), e.getPayload()))
                .collect(Collectors.joining("\n"));

        long totalTasks = projectionRepo.count();
        var metrics = metricsRegistry.getSnapshot();

        String systemPrompt = switch (persona.toLowerCase()) {
            case "roast" -> "You are a witty, sarcastic standup comedian reviewing a software team's Kanban event log. Roast bottlenecks, praise fast finishers, and keep it punchy and hilarious (under 180 words).";
            case "pirate" -> "You are a 17th-century pirate captain analyzing the crew's task board plunder. Use nautical slang, analyze velocity, and keep it under 180 words.";
            case "sports" -> "You are an energetic live ESPN sports commentator calling play-by-play highlights from a team's task event log. Keep it exciting and under 180 words.";
            default -> "You are a sharp Agile Engineering Coach. Analyze the event log for workflow bottlenecks, top contributors, and 2 actionable recommendations (under 180 words).";
        };

        String userPrompt = """
            Here is the live telemetry and recent Event Store log from TaskFlow:
            - Total Tasks on Board: %d
            - Active (Unfinished) Tasks: %d
            - Total Events Processed: %d

            Recent Event Stream (newest first):
            %s

            Give a live analysis based strictly on this data!
            """.formatted(totalTasks, metrics.activeTasks(), metrics.totalEvents(),
                eventTimeline.isEmpty() ? "No events recorded yet." : eventTimeline);

        // 2. Stream tokens live from local Ollama
        return chatClient.prompt()
                .system(systemPrompt)
                .user(userPrompt)
                .stream()
                .content();
    }

    public String executeGoal(String goal, String username, Set<String> roles) {
        return chatClient.prompt()
                .system("""
                        You are an autonomous TaskFlow Project Agent.
                        Your job is to achieve the user's goal by calling the available board tools (listCurrentTasks, createTask, moveTaskStatus).
                        Always inspect current tasks first before moving or duplicating tasks.
                        After executing the necessary tool calls, provide a concise Markdown summary of every action you took.
                        """)
                .user(goal)
                .tools(taskAgentTools)
                .toolContext(Map.of("username", username, "roles", roles))
                .call()
                .content();
    }
}
