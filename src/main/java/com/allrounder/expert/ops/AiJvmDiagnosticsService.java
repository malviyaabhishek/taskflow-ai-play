package com.allrounder.expert.ops;

import lombok.RequiredArgsConstructor;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.util.List;

@Service
@RequiredArgsConstructor
public class AiJvmDiagnosticsService {

    private final ChatClient.Builder chatClientBuilder;
    private final ObjectMapper objectMapper;

    public JvmDiagnosticReport analyzePods(List<JvmTelemetryService.PodJvmSnapshot> snapshots) {
        try {
            String telemetryJson = objectMapper.writeValueAsString(snapshots);

            return chatClientBuilder.build()
                    .prompt()
                    .system("""
                    You are a Staff Java Performance & Kubernetes SRE Engineer.
                    Analyze the provided live JVM telemetry snapshots (Heap, Metaspace, Thread States, Stack Depths, GC counts, and Deadlocks) across all Kubernetes backend pods.
                    Identify any potential bottlenecks such as high heap utilization (>75%), BLOCKED threads, deep call stacks, excessive GC pauses, or uneven load distribution across pods.
                    Set overallStatus to HEALTHY, WARNING, or CRITICAL.
                    """)
                    .user("""
                    Live Kubernetes Pod JVM Telemetry:
                    %s

                    Produce a concise, actionable diagnostic report.
                    """.formatted(telemetryJson))
                    .call()
                    .entity(JvmDiagnosticReport.class);
        } catch (Exception e) {
            throw new RuntimeException("Failed to run AI JVM bottleneck analysis: " + e.getMessage(), e);
        }
    }

    public record JvmDiagnosticReport(
            String overallStatus,
            String executiveSummary,
            String heapAndGcAnalysis,
            String threadAndStackAnalysis,
            List<String> detectedBottlenecks,
            List<String> tuningRecommendations
    ) {}
}