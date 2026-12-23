package com.allrounder.gateway;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.gateway.filter.ratelimit.KeyResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

import java.util.Map;

@SpringBootApplication
@RestController
public class TaskflowGatewayApplication {

    public static void main(String[] args) {
        SpringApplication.run(TaskflowGatewayApplication.class, args);
    }

    @Bean
    public KeyResolver userOrIpKeyResolver() {
        return exchange -> {
            String auth = exchange.getRequest().getHeaders().getFirst("Authorization");
            if (auth != null && auth.startsWith("Bearer ")) {
                return Mono.just("user:" + auth.hashCode());
            }
            var remoteAddr = exchange.getRequest().getRemoteAddress();
            String ip = (remoteAddr != null) ? remoteAddr.getAddress().getHostAddress() : "anonymous";
            return Mono.just("ip:" + ip);
        };
    }

    @RequestMapping("/fallback/backend")
    public Mono<ResponseEntity<Map<String, String>>> backendFallback() {
        return Mono.just(ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                "status", "CIRCUIT_OPEN",
                "message", "TaskFlow backend is temporarily overloaded or unavailable. Please retry shortly."
        )));
    }
}