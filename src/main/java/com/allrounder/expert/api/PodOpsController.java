package com.allrounder.expert.api;

import com.allrounder.expert.ops.AiJvmDiagnosticsService;
import com.allrounder.expert.ops.JvmTelemetryService;
import com.allrounder.expert.ops.KafkaTelemetryService;
import io.fabric8.kubernetes.api.model.Pod;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientBuilder;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.concurrent.CompletableFuture;

@RestController
@RequestMapping("/api/ops")
public class PodOpsController {

    private final JvmTelemetryService jvmService;
    private final AiJvmDiagnosticsService aiDiagnosticsService;
    private final RestClient restClient = RestClient.create();
    private final KafkaTelemetryService kafkaTelemetryService;

    public PodOpsController(JvmTelemetryService jvmService,
                            AiJvmDiagnosticsService aiDiagnosticsService,
                            KafkaTelemetryService kafkaTelemetryService) {
        this.jvmService = jvmService;
        this.aiDiagnosticsService = aiDiagnosticsService;
        this.kafkaTelemetryService = kafkaTelemetryService;
    }

    // Internal cluster endpoint called by peer pods (and usable directly)
    @GetMapping("/local-jvm")
    public JvmTelemetryService.PodJvmSnapshot getLocalJvmMetrics() {
        return jvmService.captureLocalJvm();
    }

    // Aggregated multi-pod endpoint called by the React UI
    @GetMapping("/pods/jvm")
    public List<JvmTelemetryService.PodJvmSnapshot> getAllBackendPodsJvm() {
        try (KubernetesClient k8s = new KubernetesClientBuilder().build()) {
            List<Pod> pods = k8s.pods()
                    .inNamespace("taskflow")
                    .withLabel("app", "backend")
                    .list()
                    .getItems();

            if (pods.isEmpty()) {
                return List.of(jvmService.captureLocalJvm());
            }

            List<CompletableFuture<JvmTelemetryService.PodJvmSnapshot>> futures = pods.stream()
                    .filter(p -> p.getStatus() != null && p.getStatus().getPodIP() != null)
                    .map(pod -> CompletableFuture.supplyAsync(() -> {
                        String podIp = pod.getStatus().getPodIP();
                        try {
                            return restClient.get()
                                    .uri("http://" + podIp + ":8080/api/ops/local-jvm")
                                    .retrieve()
                                    .body(JvmTelemetryService.PodJvmSnapshot.class);
                        } catch (Exception e) {
                            return jvmService.captureLocalJvm();
                        }
                    }))
                    .toList();

            return futures.stream().map(CompletableFuture::join).toList();
        } catch (Exception e) {
            // Fallback when running locally outside Kubernetes
            return List.of(jvmService.captureLocalJvm());
        }
    }

    @PostMapping("/pods/jvm/analyze")
    public ResponseEntity<AiJvmDiagnosticsService.JvmDiagnosticReport> analyzePodsWithAi() {
        List<JvmTelemetryService.PodJvmSnapshot> currentSnapshots = getAllBackendPodsJvm();
        AiJvmDiagnosticsService.JvmDiagnosticReport report = aiDiagnosticsService.analyzePods(currentSnapshots);
        return ResponseEntity.ok(report);
    }

    @GetMapping("/kafka")
    public KafkaTelemetryService.KafkaClusterSnapshot getKafkaMetrics() {
        return kafkaTelemetryService.captureKafkaMetrics();
    }

    @Tool(description = "Inspect live JVM Heap memory, Metaspace, Thread States, Stack Depths, " +
            "and Deadlocks across all Kubernetes backend pods.")
    public List<JvmTelemetryService.PodJvmSnapshot> inspectKubernetesPodsJvm() {
        return getAllBackendPodsJvm();
    }
}