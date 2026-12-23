package com.allrounder.expert.messaging;

import com.allrounder.expert.api.EventStreamController;
import com.allrounder.expert.domain.events.TaskCreatedEvent;
import com.allrounder.expert.domain.events.TaskEvent;
import com.allrounder.expert.domain.events.TaskStatusChangedEvent;
import com.allrounder.expert.matrics.LiveMetricsRegistry;
import com.allrounder.expert.service.TaskProjector;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.ObjectMapper;

@Slf4j
@Component
@RequiredArgsConstructor
public class KafkaEventBridge {

    public static final String TOPIC = "taskflow.domain-events";

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper objectMapper;
    private final TaskProjector taskProjector;
    private final EventStreamController sseController;
    private final LiveMetricsRegistry metricsRegistry;

    // 1. Producer: Publishes to Kafka strictly AFTER PostgreSQL commits
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void publishToKafka(TaskEvent event) {
        try {
            EventEnvelope envelope = new EventEnvelope(
                    event.getClass().getSimpleName(),
                    objectMapper.writeValueAsString(event)
            );
            String key = event.taskId().toString();
            String value = objectMapper.writeValueAsString(envelope);

            kafkaTemplate.send(TOPIC, key, value);
            log.info("Published {} to Kafka topic={} key={}", envelope.eventType(), TOPIC, key);
        } catch (Exception e) {
            log.error("Failed to publish event {} to Kafka", event.eventId(), e);
        }
    }

    // 2. Consumer Group A (Competing Consumers): Only ONE pod projects to PostgreSQL & evicts Redis
    @KafkaListener(topics = TOPIC, groupId = "task-projector-group")
    public void consumeForProjection(String message) {
        TaskEvent event = unwrap(message);
        taskProjector.applyEventFromKafka(event);
    }

    // 3. Consumer Group B (Broadcast per Pod): EVERY pod pushes SSE & updates local metrics
    @KafkaListener(topics = TOPIC, groupId = "sse-pod-${HOSTNAME:local}")
    public void consumeForLiveSse(String message) {
        TaskEvent event = unwrap(message);
        metricsRegistry.recordEvent(event);
        sseController.broadcastEvent(event);
    }

    private TaskEvent unwrap(String message) {
        try {
            EventEnvelope envelope = objectMapper.readValue(message, EventEnvelope.class);
            return switch (envelope.eventType()) {
                case "TaskCreatedEvent" -> objectMapper.readValue(envelope.payload(), TaskCreatedEvent.class);
                case "TaskStatusChangedEvent" -> objectMapper.readValue(envelope.payload(), TaskStatusChangedEvent.class);
                default -> throw new IllegalArgumentException("Unknown event type: " + envelope.eventType());
            };
        } catch (Exception e) {
            throw new RuntimeException("Failed to deserialize Kafka event envelope", e);
        }
    }

    public record EventEnvelope(String eventType, String payload) {}
}
