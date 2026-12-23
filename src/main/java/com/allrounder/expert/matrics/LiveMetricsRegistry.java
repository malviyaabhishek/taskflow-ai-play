package com.allrounder.expert.matrics;

import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.locks.ReentrantReadWriteLock;

@Component
public class LiveMetricsRegistry {

    private final AtomicLong totalEventsProcessed = new AtomicLong(0);
    private final AtomicLong activeTasksCount = new AtomicLong(0);

    // volatile ensures immediate visibility of reference updates across CPU caches
    private volatile Instant lastEventTimestamp = Instant.EPOCH;

    private final ReentrantReadWriteLock rwLock = new ReentrantReadWriteLock();

    public void onTaskEvent(TaskEvent event) {
        rwLock.readLock().lock();
        try {
            totalEventsProcessed.incrementAndGet();
            lastEventTimestamp = event.occurredAt();

            if (event instanceof TaskCreatedEvent) {
                activeTasksCount.incrementAndGet();
            } else if (event instanceof TaskStatusChangedEvent e && "DONE".equals(e.newStatus())) {
                activeTasksCount.decrementAndGet();
            }
        } finally {
            rwLock.readLock().unlock();
        }
    }

    public MetricsSnapshot getSnapshot() {
        rwLock.readLock().lock();
        try {
            return new MetricsSnapshot(
                    totalEventsProcessed.get(),
                    activeTasksCount.get(),
                    lastEventTimestamp
            );
        } finally {
            rwLock.readLock().unlock();
        }
    }

    public void resetMetrics() {
        rwLock.writeLock().lock(); // Exclusive write lock blocks readers during reset
        try {
            totalEventsProcessed.set(0);
            activeTasksCount.set(0);
            lastEventTimestamp = Instant.EPOCH;
        } finally {
            rwLock.writeLock().unlock();
        }
    }

    public void recordEvent(TaskEvent event) {
        totalEventsProcessed.incrementAndGet();
        if (event instanceof TaskCreatedEvent) {
            activeTasksCount.incrementAndGet();
        } else if (event instanceof TaskStatusChangedEvent statusEvent && "DONE".equals(statusEvent.newStatus())) {
            activeTasksCount.decrementAndGet();
        }
    }

    public record MetricsSnapshot(long totalEvents, long activeTasks, Instant lastUpdated) {}
}
