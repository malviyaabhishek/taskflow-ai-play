package com.allrounder.expert.cucumber;

import com.allrounder.expert.cache.config.lock.RedisDistributedLock;
import com.allrounder.expert.messaging.KafkaEventBridge;
import io.cucumber.java.Before;
import io.cucumber.java.en.Given;
import io.cucumber.java.en.Then;
import io.cucumber.java.en.When;
import io.cucumber.spring.CucumberContextConfiguration;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.cache.CacheManager;
import org.springframework.cache.concurrent.ConcurrentMapCache;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.result.MockMvcResultMatchers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.UUID;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.fail;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@CucumberContextConfiguration
@SpringBootTest
@AutoConfigureMockMvc
public class TaskLifecycleSteps {
    private static final String TOKEN = "cucumber-test-token";
    private static final long PROJECTION_TIMEOUT_NANOS = TimeUnit.SECONDS.toNanos(5);

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private RedisDistributedLock distributedLock;

    @MockitoBean
    private KafkaEventBridge kafkaEventBridge;

    @MockitoBean
    private CacheManager cacheManager;

    private String authenticatedUser;
    private UUID taskId;

    @Before
    public void configureTestDoubles() {
        authenticatedUser = "cucumber-assignee";
        taskId = null;
        when(jwtDecoder.decode(TOKEN)).thenAnswer(ignored -> Jwt.withTokenValue(TOKEN)
                .header("alg", "none")
                .claim("preferred_username", authenticatedUser)
                .subject(authenticatedUser)
                .build());
        when(distributedLock.tryAcquire(anyString(), any(), any())).thenReturn("cucumber-lock-token");
        when(cacheManager.getCache(anyString()))
                .thenAnswer(invocation -> new ConcurrentMapCache(invocation.getArgument(0)));
    }

    @Given("I am authenticated as {string}")
    public void authenticatedAs(String username) {
        authenticatedUser = username;
    }

    @When("I create a task titled {string} assigned to me")
    public void createTaskAssignedToMe(String title) throws Exception {
        String requestBody = objectMapper.writeValueAsString(
                new CreateTaskRequest(title, authenticatedUser));
        MvcResult result = mockMvc.perform(authenticated(post("/api/tasks"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(requestBody))
                .andExpect(MockMvcResultMatchers.status().isOk())
                .andReturn();

        taskId = UUID.fromString(objectMapper.readTree(result.getResponse().getContentAsString())
                .path("taskId").asText());
    }

    @When("I move the task to {string}")
    public void moveTaskTo(String status) throws Exception {
        mockMvc.perform(authenticated(patch("/api/tasks/{taskId}/status", taskId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new MoveTaskRequest(status))))
                .andExpect(MockMvcResultMatchers.status().isOk());
    }

    @Then("the task board eventually shows the task as {string}")
    public void taskBoardEventuallyShowsStatus(String expectedStatus) throws Exception {
        long deadline = System.nanoTime() + PROJECTION_TIMEOUT_NANOS;
        String actualStatus = null;
        while (System.nanoTime() < deadline) {
            MvcResult result = mockMvc.perform(authenticated(get("/api/tasks")))
                    .andExpect(MockMvcResultMatchers.status().isOk())
                    .andReturn();
            JsonNode tasks = objectMapper.readTree(result.getResponse().getContentAsString());
            for (JsonNode task : tasks) {
                if (taskId.toString().equals(task.path("id").asText())) {
                    actualStatus = task.path("status").asText();
                    if (expectedStatus.equals(actualStatus)) {
                        return;
                    }
                    break;
                }
            }
            Thread.sleep(25);
        }
        fail("Expected task " + taskId + " to reach status " + expectedStatus
                + " but board showed " + actualStatus + " before timeout");
    }

    @Then("its event history contains versions 1, 2, and 3")
    public void eventHistoryContainsThreeVersions() throws Exception {
        MvcResult result = mockMvc.perform(authenticated(get("/api/tasks/{taskId}/events", taskId)))
                .andExpect(MockMvcResultMatchers.status().isOk())
                .andReturn();
        JsonNode events = objectMapper.readTree(result.getResponse().getContentAsString());

        assertEquals(3, events.size());
        assertEquals(1, events.get(0).path("version").asLong());
        assertEquals("TaskCreatedEvent", events.get(0).path("eventType").asText());
        assertEquals(2, events.get(1).path("version").asLong());
        assertEquals("TaskStatusChangedEvent", events.get(1).path("eventType").asText());
        assertEquals(3, events.get(2).path("version").asLong());
        assertEquals("TaskStatusChangedEvent", events.get(2).path("eventType").asText());
    }

    @Then("replaying the task through version {int} shows status {string}")
    public void replayShowsStatus(int version, String expectedStatus) throws Exception {
        MvcResult result = mockMvc.perform(authenticated(
                        get("/api/tasks/{taskId}/replay", taskId).param("upToVersion", Integer.toString(version))))
                .andExpect(MockMvcResultMatchers.status().isOk())
                .andReturn();

        assertEquals(expectedStatus, objectMapper.readTree(result.getResponse().getContentAsString())
                .path("status").asText());
    }

    private MockHttpServletRequestBuilder authenticated(MockHttpServletRequestBuilder request) {
        return request.header("Authorization", "Bearer " + TOKEN);
    }

    private record CreateTaskRequest(String title, String assignee) {
    }

    private record MoveTaskRequest(String status) {
    }
}
