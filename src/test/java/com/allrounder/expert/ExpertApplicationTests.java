package com.allrounder.expert;

import com.allrounder.expert.messaging.KafkaEventBridge;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest
class ExpertApplicationTests {

	@MockitoBean
	private JwtDecoder jwtDecoder;

	@MockitoBean
	private KafkaEventBridge kafkaEventBridge;

	@Test
	void contextLoads() {
	}

}
