package com.allrounder.expert.ops;

import org.springframework.stereotype.Service;

import java.lang.management.*;
import java.net.InetAddress;
import java.time.Instant;
import java.util.*;

@Service
public class JvmTelemetryService {

    public PodJvmSnapshot captureLocalJvm() {
        String podName = System.getenv().getOrDefault("HOSTNAME", resolveHostName());
        MemoryMXBean memoryBean = ManagementFactory.getMemoryMXBean();
        MemoryUsage heap = memoryBean.getHeapMemoryUsage();
        MemoryUsage nonHeap = memoryBean.getNonHeapMemoryUsage();

        long heapUsedMb = heap.getUsed() / (1024 * 1024);
        long heapMaxMb = Math.max(1, heap.getMax() / (1024 * 1024));
        double heapUsagePercent = Math.round(((double) heapUsedMb / heapMaxMb) * 1000.0) / 10.0;
        long nonHeapUsedMb = nonHeap.getUsed() / (1024 * 1024);

        // GC stats
        long totalGcCount = 0;
        long totalGcTimeMs = 0;
        for (GarbageCollectorMXBean gc : ManagementFactory.getGarbageCollectorMXBeans()) {
            if (gc.getCollectionCount() > 0) totalGcCount += gc.getCollectionCount();
            if (gc.getCollectionTime() > 0) totalGcTimeMs += gc.getCollectionTime();
        }

        // Thread & Stack inspection
        ThreadMXBean threadBean = ManagementFactory.getThreadMXBean();
        long[] deadlockedIds = threadBean.findDeadlockedThreads();
        int deadlockedCount = (deadlockedIds != null) ? deadlockedIds.length : 0;

        ThreadInfo[] infos = threadBean.dumpAllThreads(false, false);
        Map<String, Integer> stateCounts = new LinkedHashMap<>();
        List<ThreadStackSummary> notableThreads = new ArrayList<>();
        int maxStackDepth = 0;

        for (ThreadInfo info : infos) {
            if (info == null) continue;
            String state = info.getThreadState().name();
            stateCounts.merge(state, 1, Integer::sum);

            StackTraceElement[] stack = info.getStackTrace();
            maxStackDepth = Math.max(maxStackDepth, stack.length);

            // Capture blocked threads or application threads for bottleneck analysis
            boolean isBlocked = info.getThreadState() == Thread.State.BLOCKED;
            boolean isAppThread = Arrays.stream(stack)
                    .anyMatch(el -> el.getClassName().contains("taskflow") || el.getClassName().contains("allrounder"));

            if (isBlocked || isAppThread) {
                List<String> topFrames = Arrays.stream(stack)
                        .limit(6)
                        .map(StackTraceElement::toString)
                        .toList();
                notableThreads.add(new ThreadStackSummary(
                        info.getThreadName(),
                        state,
                        stack.length,
                        info.getLockName(),
                        topFrames
                ));
            }
        }

        // Configured thread stack size (-Xss) from JVM input arguments
        String configuredXss = ManagementFactory.getRuntimeMXBean().getInputArguments().stream()
                .filter(arg -> arg.startsWith("-Xss"))
                .findFirst()
                .orElse("Default (1MB on 64-bit)");

        double systemLoad = ManagementFactory.getOperatingSystemMXBean().getSystemLoadAverage();

        return new PodJvmSnapshot(
                podName,
                Instant.now(),
                heapUsedMb,
                heapMaxMb,
                heapUsagePercent,
                nonHeapUsedMb,
                configuredXss,
                maxStackDepth,
                threadBean.getThreadCount(),
                threadBean.getPeakThreadCount(),
                deadlockedCount,
                stateCounts,
                totalGcCount,
                totalGcTimeMs,
                systemLoad,
                notableThreads.stream().limit(12).toList()
        );
    }

    private String resolveHostName() {
        try {
            return InetAddress.getLocalHost().getHostName();
        } catch (Exception e) {
            return "local-jvm";
        }
    }

    public record ThreadStackSummary(
            String threadName,
            String state,
            int stackDepth,
            String waitingOnLock,
            List<String> topStackFrames
    ) {}

    public record PodJvmSnapshot(
            String podName,
            Instant capturedAt,
            long heapUsedMb,
            long heapMaxMb,
            double heapUsagePercent,
            long nonHeapUsedMb,
            String configuredStackSize,
            int maxObservedStackDepth,
            int liveThreadCount,
            int peakThreadCount,
            int deadlockedThreadCount,
            Map<String, Integer> threadStates,
            long gcCollectionCount,
            long gcTimeMs,
            double systemLoadAverage,
            List<ThreadStackSummary> notableThreads
    ) {}
}