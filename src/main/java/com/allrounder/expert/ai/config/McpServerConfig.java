package com.allrounder.expert.ai.config;

import com.allrounder.expert.tool.OpsAgentTools;
import com.allrounder.expert.tool.TaskAgentTools;
import org.springframework.ai.tool.ToolCallbackProvider;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class McpServerConfig {

    @Bean
    public ToolCallbackProvider taskflowMcpTools(TaskAgentTools taskAgentTools,
                                                 OpsAgentTools opsAgentTools) {
        return MethodToolCallbackProvider.builder()
                .toolObjects(taskAgentTools, opsAgentTools)
                .build();
    }
}
