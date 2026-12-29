package com.allrounder.expert.tool;

import com.allrounder.expert.ops.JvmTelemetryService;
import lombok.RequiredArgsConstructor;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class OpsAgentTools {

    private final JvmTelemetryService jvmTelemetryService;

    @Tool(description = "Inspect live JVM Heap memory, Metaspace, Thread States, Stack Depths, and Deadlocks for the current Kubernetes backend pod.")
    public JvmTelemetryService.PodJvmSnapshot inspectPodJvmMetrics() {
        return jvmTelemetryService.captureLocalJvm();
    }
}