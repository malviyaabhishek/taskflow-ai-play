package com.allrounder.expert;

import com.allrounder.expert.cache.config.lock.RedisDistributedLock;
import com.allrounder.expert.command.CreateTaskCommand;
import com.allrounder.expert.command.MoveTaskCommand;
import com.allrounder.expert.domain.model.TaskAggregate;
import com.allrounder.expert.matrics.LiveMetricsRegistry;
import com.allrounder.expert.messaging.KafkaEventBridge;
import com.allrounder.expert.persistence.EventStoreRepository;
import com.allrounder.expert.service.EventStoreService;
import com.allrounder.expert.service.TaskCommandHandler;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

@SpringBootTest
class TaskConcurrencyStressTest {

    @Autowired
    private TaskCommandHandler commandHandler;

    @MockitoBean
    private RedisDistributedLock distributedLock;

    @MockitoBean
    private KafkaEventBridge kafkaEventBridge;

    @Autowired
    private EventStoreService eventStoreService;

    @Autowired
    private EventStoreRepository eventStoreRepository;

    @Autowired
    private LiveMetricsRegistry metricsRegistry;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @BeforeEach
    void setUpLocks() {
        when(distributedLock.tryAcquire(anyString(), any(), any()))
                .thenReturn("mock-lock-token");
    }

    @Test
    void shouldHandle50ConcurrentUpdatesOnSameTaskWithoutVersionCollisions() throws InterruptedException {
        metricsRegistry.resetMetrics();

        // 1. Create a single shared task (version 1)
        UUID sharedTaskId = commandHandler.handle(
                new CreateTaskCommand("High-Contention Benchmark Task", "load-tester", "load-tester")
        );

        int threadCount = 50;
        ExecutorService executor = Executors.newFixedThreadPool(threadCount);
        CountDownLatch readyLatch = new CountDownLatch(threadCount);
        CountDownLatch startGun = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(threadCount);

        AtomicInteger successCount = new AtomicInteger(0);
        List<Throwable> errors = new CopyOnWriteArrayList<>();

        // 2. Stage 50 worker threads that alternate between IN_PROGRESS and DONE simultaneously
        for (int i = 0; i < threadCount; i++) {
            final String targetStatus = (i % 2 == 0) ? "IN_PROGRESS" : "DONE";
            executor.submit(() -> {
                readyLatch.countDown(); // Signal thread is ready at the starting line
                try {
                    startGun.await();   // Wait for all 50 threads to fire at the exact same instant
                    commandHandler.handle(
                            new MoveTaskCommand(sharedTaskId, targetStatus, "load-tester", Set.of("ROLE_ADMIN")));
                    successCount.incrementAndGet();
                } catch (Throwable t) {
                    errors.add(t);
                } finally {
                    doneLatch.countDown();
                }
            });
        }

        // Wait until all 50 threads are poised, then fire!
        readyLatch.await();
        startGun.countDown();
        boolean finished = doneLatch.await(15, TimeUnit.SECONDS);
        executor.shutdown();

        assertTrue(finished, "All 50 concurrent threads should finish within 15 seconds");
        assertTrue(errors.isEmpty(), "Expected zero lock/version exceptions, but got: " + errors);
        assertEquals(threadCount, successCount.get(), "All 50 commands must succeed");

        // 3. Verify Event Store integrity: 1 CreateEvent + 50 MoveEvents = 51 strictly ordered versions
        TaskAggregate finalAggregate = eventStoreService.loadAggregate(sharedTaskId);
        assertEquals(51L, finalAggregate.getVersion());
        assertEquals(51, eventStoreRepository.findByTaskIdOrderByVersionAsc(sharedTaskId).size());

        // 4. Verify AtomicLong + ReentrantReadWriteLock metrics accuracy
        assertEquals(51L, metricsRegistry.getSnapshot().totalEvents());
    }
}