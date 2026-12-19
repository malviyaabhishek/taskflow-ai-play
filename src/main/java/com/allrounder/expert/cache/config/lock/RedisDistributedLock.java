package com.allrounder.expert.cache.config.lock;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Collections;
import java.util.UUID;

@Component
public class RedisDistributedLock {

    private final StringRedisTemplate redisTemplate;

    // Atomic compare-and-delete Lua script: only deletes the lock if the caller still owns the token
    private static final DefaultRedisScript<Long> UNLOCK_SCRIPT = new DefaultRedisScript<>(
            "if redis.call('get', KEYS[1]) == ARGV[1] then " +
                    "    return redis.call('del', KEYS[1]) " +
                    "else " +
                    "    return 0 " +
                    "end",
            Long.class
    );

    public RedisDistributedLock(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    /**
     * Tries to acquire a distributed lock with spin-retry up to waitTimeout.
     * @return The unique lock owner token if acquired, or null if timed out.
     */
    public String tryAcquire(String lockKey, Duration leaseTime, Duration waitTimeout) {
        String ownerToken = UUID.randomUUID().toString();
        long deadline = System.currentTimeMillis() + waitTimeout.toMillis();

        while (System.currentTimeMillis() < deadline) {
            Boolean acquired = redisTemplate.opsForValue()
                    .setIfAbsent(lockKey, ownerToken, leaseTime);

            if (Boolean.TRUE.equals(acquired)) {
                return ownerToken;
            }

            try {
                Thread.sleep(25); // Backoff 25ms before retrying
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return null;
            }
        }
        return null;
    }

    public void release(String lockKey, String ownerToken) {
        if (ownerToken == null) return;
        redisTemplate.execute(UNLOCK_SCRIPT, Collections.singletonList(lockKey), ownerToken);
    }
}

