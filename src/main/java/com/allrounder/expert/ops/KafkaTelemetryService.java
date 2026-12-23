package com.allrounder.expert.ops;

import com.allrounder.expert.messaging.KafkaEventBridge;
import lombok.RequiredArgsConstructor;
import org.apache.kafka.clients.admin.*;
import org.apache.kafka.clients.consumer.OffsetAndMetadata;
import org.apache.kafka.common.TopicPartition;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.TimeUnit;

@Service
@RequiredArgsConstructor
public class KafkaTelemetryService {

    private final KafkaAdmin kafkaAdmin;

    public KafkaClusterSnapshot captureKafkaMetrics() {
        try (AdminClient admin = AdminClient.create(kafkaAdmin.getConfigurationProperties())) {
            // 1. Describe broker cluster
            DescribeClusterResult cluster = admin.describeCluster();
            String clusterId = cluster.clusterId().get(3, TimeUnit.SECONDS);
            int brokerCount = cluster.nodes().get(3, TimeUnit.SECONDS).size();

            // 2. Describe topic partitions & end offsets
            TopicDescription topicDesc = admin.describeTopics(List.of(KafkaEventBridge.TOPIC))
                    .allTopicNames().get(3, TimeUnit.SECONDS).get(KafkaEventBridge.TOPIC);

            List<TopicPartition> partitions = topicDesc.partitions().stream()
                    .map(p -> new TopicPartition(KafkaEventBridge.TOPIC, p.partition()))
                    .toList();

            Map<TopicPartition, OffsetSpec> latestQueries = new HashMap<>();
            partitions.forEach(tp -> latestQueries.put(tp, OffsetSpec.latest()));
            Map<TopicPartition, ListOffsetsResult.ListOffsetsResultInfo> endOffsets =
                    admin.listOffsets(latestQueries).all().get(3, TimeUnit.SECONDS);

            long totalMessagesInTopic = endOffsets.values().stream()
                    .mapToLong(ListOffsetsResult.ListOffsetsResultInfo::offset)
                    .sum();

            // 3. List Consumer Groups & calculate Lag per group
            Collection<GroupListing> groups = admin.listGroups(ListGroupsOptions.forConsumerGroups())
                    .all().get(3, TimeUnit.SECONDS);

            List<ConsumerGroupStats> groupStatsList = new ArrayList<>();
            for (GroupListing group : groups) {
                String groupId = group.groupId();
                Map<TopicPartition, OffsetAndMetadata> committed = admin
                        .listConsumerGroupOffsets(groupId)
                        .partitionsToOffsetAndMetadata().get(3, TimeUnit.SECONDS);

                long groupLag = 0;
                long groupCommitted = 0;
                for (TopicPartition tp : partitions) {
                    long endOffset = endOffsets.get(tp).offset();
                    long currentOffset = committed.containsKey(tp) && committed.get(tp) != null
                            ? committed.get(tp).offset()
                            : 0L;
                    groupCommitted += currentOffset;
                    groupLag += Math.max(0, endOffset - currentOffset);
                }

                ConsumerGroupDescription desc = admin.describeConsumerGroups(List.of(groupId))
                        .all().get(3, TimeUnit.SECONDS).get(groupId);

                groupStatsList.add(new ConsumerGroupStats(
                        groupId,
                        desc.groupState().toString(),
                        desc.members().size(),
                        groupCommitted,
                        groupLag
                ));
            }

            return new KafkaClusterSnapshot(
                    "ONLINE",
                    clusterId,
                    brokerCount,
                    KafkaEventBridge.TOPIC,
                    partitions.size(),
                    totalMessagesInTopic,
                    groupStatsList
            );
        } catch (Exception e) {
            return new KafkaClusterSnapshot("OFFLINE", "unavailable", 0, KafkaEventBridge.TOPIC, 0, 0, List.of());
        }
    }

    public record ConsumerGroupStats(
            String groupId,
            String state,
            int activeMembers,
            long committedOffset,
            long totalLag
    ) {}

    public record KafkaClusterSnapshot(
            String status,
            String clusterId,
            int brokerCount,
            String topicName,
            int partitionCount,
            long totalMessagesPublished,
            List<ConsumerGroupStats> consumerGroups
    ) {}
}
