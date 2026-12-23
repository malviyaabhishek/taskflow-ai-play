package com.allrounder.expert.api;

import com.allrounder.expert.service.AiAnalyticsService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Flux;

import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/ai")
public class AiAnalyticsController {

    private final AiAnalyticsService aiAnalyticsService;

    public AiAnalyticsController(AiAnalyticsService aiAnalyticsService) {
        this.aiAnalyticsService = aiAnalyticsService;
    }

    @GetMapping(value = "/analyze/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<String> streamAnalysis(@RequestParam(defaultValue = "coach") String persona) {
        return aiAnalyticsService.streamAnalytics(persona);
    }

    @PostMapping("/goal")
    public ResponseEntity<Map<String, String>> executeGoal(@RequestBody GoalRequest req,
                                                           @AuthenticationPrincipal Jwt jwt,
                                                           Authentication auth) {
        try {
            String username = jwt.getClaimAsString("preferred_username");
            Set<String> roles = auth.getAuthorities().stream()
                    .map(GrantedAuthority::getAuthority)
                    .collect(Collectors.toSet());

            String summary = aiAnalyticsService.executeGoal(req.goal(), username, roles);
            return ResponseEntity.ok(Map.of("result", summary));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("result", "⚠️ Agent error: " + e.getMessage()));
        }
    }

    public record GoalRequest(String goal) {}
}
