package com.de.governance.brd.config;


import com.de.governance.brd.agent.CollibraSemanticMatchingAgent;
import com.de.governance.brd.agent.DatabricksPipelineAgent;
import com.de.governance.brd.agent.DataLineageAgent;
import com.de.governance.brd.agent.GovernanceValidationAgent;
import com.de.governance.brd.agent.SttmGenerationAgent;
import com.de.governance.brd.semantic.CollibraBatchValidationTool;
import com.de.governance.brd.semantic.DatabricksCatalogTool;
import dev.langchain4j.memory.chat.MessageWindowChatMemory;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.service.AiServices;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class GovernanceAgentConfiguration {

  @Bean
  public GovernanceValidationAgent governanceValidationAgent(ChatModel chatModel,
      CollibraBatchValidationTool collibraBatchValidationTool,
      DatabricksCatalogTool databricksTool) {

    return AiServices.builder(GovernanceValidationAgent.class).chatModel(chatModel)
        // Register both tools with the agent.
        .tools(collibraBatchValidationTool, databricksTool)
        // Separate conversation memory by workflow ID.
        .chatMemoryProvider(
            memoryId -> MessageWindowChatMemory.builder().id(memoryId).maxMessages(500).build())
        .build();
  }

  @Bean
  public CollibraSemanticMatchingAgent collibraSemanticMatchingAgent(ChatModel chatModel) {
    return AiServices.builder(CollibraSemanticMatchingAgent.class).chatModel(chatModel).build();
  }

  @Bean
  public SttmGenerationAgent sttmGenerationAgent(ChatModel chatModel) {
    return AiServices.builder(SttmGenerationAgent.class).chatModel(chatModel).build();
  }

  @Bean
  public DatabricksPipelineAgent databricksPipelineAgent(ChatModel chatModel) {
    return AiServices.builder(DatabricksPipelineAgent.class).chatModel(chatModel).build();
  }

  @Bean
  public DataLineageAgent dataLineageAgent(ChatModel chatModel) {
    return AiServices.builder(DataLineageAgent.class).chatModel(chatModel).build();
  }
}