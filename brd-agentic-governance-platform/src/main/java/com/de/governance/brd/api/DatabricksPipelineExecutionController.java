package com.de.governance.brd.api;

import com.de.governance.brd.agent.DatabricksPipelineAgent;
import com.de.governance.brd.databricks.DatabricksPipelineService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StreamUtils;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequestMapping("/api/v1/pipelines")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class DatabricksPipelineExecutionController {

  private final ObjectMapper objectMapper;
  private final DatabricksPipelineAgent pipelineAgent;
  private final DatabricksPipelineService pipelineService;
  private final ObjectMapper mapper = new ObjectMapper();

  @PostMapping("/deploy-and-start-mock")
  public ResponseEntity<?> generateAndStartPipeline(@RequestBody String sttmJson) {
    try {
      // 1. Agent synthesizes PySpark Lakeflow code from STTM
      String pySparkScript = pipelineAgent.generateDltPipeline(sttmJson);

      // 2. Extract catalog, schema, and table target coordinates
      JsonNode root = mapper.readTree(sttmJson);
      String targetQualified = root.path("pipelineExecution").path("targetTable").asText();
      String[] targetParts = targetQualified.split("\\.");

      String catalog = targetParts.length > 0 ? targetParts[0] : "xpier";
      String schema = targetParts.length > 1 ? targetParts[1] : "default";
      String tableName = targetParts.length > 2 ? targetParts[2] : "active_customer_summary";

      // 3. Import script directly into the user workspace
      String workspaceScriptPath = String.format(
          "/Workspace/Users/cnaidu@dataeconomy.ai/generated_pipelines/%s.py", tableName);

      pipelineService.uploadScriptToWorkspace(workspaceScriptPath, pySparkScript);

      // 4. Create the Serverless Pipeline & Trigger Run
      String pipelineId = pipelineService.getOrCreateServerlessPipeline(
          tableName, catalog, schema, workspaceScriptPath);

      String updateId = pipelineService.triggerPipelineRun(pipelineId);

      return ResponseEntity.ok(
          Map.of("status", "SUBMITTED", "pipelineId", pipelineId, "updateId", updateId,
              "targetTable", targetQualified, "generatedPySpark", pySparkScript));
    } catch (Exception e) {
      return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
    }
  }

  @PostMapping("/deploy-and-start")
  public ResponseEntity<?> generateAndStartPipeline(@RequestBody(required = false) String sttmJson,
      @RequestParam(defaultValue = "pipelines/active_customer_summary.py") String resourceScriptPath) {
    try {

      // 1. Load the static PySpark script from src/main/resources
      ClassPathResource resource = new ClassPathResource(resourceScriptPath);

      if (!resource.exists()) {
        return ResponseEntity.badRequest()
            .body(Map.of("error", "Resource script not found at classpath:" + resourceScriptPath));
      }

      String pySparkScript = StreamUtils.copyToString(resource.getInputStream(),
          StandardCharsets.UTF_8);

      log.info("Loaded test Python script from classpath: {}", resourceScriptPath);

      // Default fallback aligned to your demo environment
      String catalog = "customer360_demo";
      String schema = "gold";
      String tableName = "active_customer_summary";

      if (sttmJson != null && !sttmJson.isBlank()) {
        JsonNode root = mapper.readTree(sttmJson);

        // 1. Try reading from pipelineExecution.targetTable
        String targetQualified = root.path("pipelineExecution").path("targetTable").asText();

        // 2. Fallback: Try reading from targetConfiguration
        if (targetQualified.isBlank() && root.has("targetConfiguration")) {
          catalog = root.path("targetConfiguration").path("catalog").asText(catalog);
          schema = root.path("targetConfiguration").path("schema").asText(schema);
          tableName = root.path("targetConfiguration").path("table").asText(tableName);
        }
        // 3. Fallback: Try reading from the first mapped target column
        else if (targetQualified.isBlank() && root.has("mappings") && root.path("mappings")
            .isArray() && !root.path("mappings").isEmpty()) {
          JsonNode firstTarget = root.path("mappings").get(0).path("target");
          catalog = firstTarget.path("catalog").asText(catalog);
          schema = firstTarget.path("schema").asText(schema);
          tableName = firstTarget.path("table").asText(tableName);
        }
        // 4. Parse from targetQualified if present
        else if (!targetQualified.isBlank()) {
          String[] targetParts = targetQualified.split("\\.");
          catalog = targetParts.length > 0 ? targetParts[0] : catalog;
          schema = targetParts.length > 1 ? targetParts[1] : schema;
          tableName = targetParts.length > 2 ? targetParts[2] : tableName;
        }
      }

      String targetQualified = String.format("%s.%s.%s", catalog, schema, tableName);

      // 3. Upload script directly to Databricks Workspace
      String workspaceScriptPath = String.format(
          "/Workspace/Users/cnaidu@dataeconomy.ai/generated_pipelines/%s.py", tableName);

      pipelineService.uploadScriptToWorkspace(workspaceScriptPath, pySparkScript);

      // 4. Create the Serverless DLT Pipeline & Trigger Run
      String pipelineId = pipelineService.getOrCreateServerlessPipeline(
          tableName, catalog, schema, workspaceScriptPath);

      String updateId = pipelineService.triggerPipelineRun(pipelineId);

      return ResponseEntity.ok(
          Map.of("status", "SUBMITTED", "pipelineId", pipelineId, "updateId", updateId,
              "targetTable", targetQualified, "sourceScript", resourceScriptPath,
              "generatedPySpark", pySparkScript));

    } catch (Exception e) {
      log.error("Failed to deploy test pipeline", e);
      return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
    }
  }

  /**
   * Step 1: Uploads script, configures pipeline, and initiates a validation dry-run.
   */
  @PostMapping("/dry-run")
  public ResponseEntity<?> validatePipelinePlan(@RequestBody String sttmJson,
      @RequestParam(defaultValue = "pipelines/active_customer_summary.py") String resourceScriptPath) {

    try {

      // 1. Call the agent (returns JSON)
     // String agentJson = pipelineAgent.generateDltPipeline(sttmJson);

      // 2. Parse JSON and extract the raw Python script string
     // JsonNode agentJsonRoot = objectMapper.readTree(agentJson);
    //  String pySparkScript = agentJsonRoot.path("pipelineCode").asText();

      // 1. Load the static PySpark script from src/main/resources
      ClassPathResource resource = new ClassPathResource(resourceScriptPath);

      if (!resource.exists()) {
        return ResponseEntity.badRequest()
            .body(Map.of("error", "Resource script not found at classpath:" + resourceScriptPath));
      }

      String pySparkScript = StreamUtils.copyToString(resource.getInputStream(),
          StandardCharsets.UTF_8);

      log.info(pySparkScript);

      if (pySparkScript.isBlank()) {
        throw new IllegalStateException(
            "LLM response did not contain 'pipelineCode': " + pySparkScript);
      }

      // 2. Resolve target coordinates dynamically
      JsonNode root = mapper.readTree(sttmJson);
      String targetQualified = root.path("pipelineExecution").path("targetTable")
          .asText("customer360_demo.gold.active_customer_summary");
      String[] parts = targetQualified.split("\\.");
      String catalog = parts.length > 0 ? parts[0] : "customer360_demo";
      String schema = parts.length > 1 ? parts[1] : "gold";
      String tableName = parts.length > 2 ? parts[2] : "active_customer_summary";

      // 3. Upload script to workspace
      String workspaceScriptPath = String.format(
          "/Workspace/Users/cnaidu@dataeconomy.ai/generated_pipelines/%s.py", tableName);
      pipelineService.uploadScriptToWorkspace(workspaceScriptPath, pySparkScript);

      // 4. Create or update the pipeline
      String pipelineId = pipelineService.getOrCreateServerlessPipeline(
          tableName, catalog, schema, workspaceScriptPath);

      // 5. Trigger Dry Run (validate_only = true)
      String updateId = pipelineService.triggerPipelineDryRun(pipelineId);

      return ResponseEntity.ok(
          Map.of("status", "VALIDATING", "pipelineId", pipelineId, "updateId", updateId,
              "targetTable", targetQualified, "generatedPySpark", pySparkScript));
    } catch (Exception e) {
      log.error("Dry run failed to initiate", e);
      return ResponseEntity.internalServerError().body(Map.of("error", e.getMessage()));
    }
  }

  /**
   * Step 2: Polls dry-run validation progress.
   */
  @GetMapping("/dry-run/status/{pipelineId}/{updateId}")
  public ResponseEntity<?> getDryRunStatus(@PathVariable String pipelineId,
      @PathVariable String updateId) throws Exception {

    Map<String, Object> result = pipelineService.getDryRunStatus(pipelineId, updateId);
    return ResponseEntity.ok(result);
  }

  @GetMapping("/status/{pipelineId}/{updateId}")
  public ResponseEntity<Map<String, String>> pollStatus(@PathVariable String pipelineId,
      @PathVariable String updateId) throws Exception {

    String state = pipelineService.getUpdateState(pipelineId, updateId);
    return ResponseEntity.ok(Map.of("state", state));
  }

}