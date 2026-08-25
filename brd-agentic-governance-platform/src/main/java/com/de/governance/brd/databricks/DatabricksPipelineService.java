package com.de.governance.brd.databricks;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class DatabricksPipelineService {

  private static final Set<String> ACTIVE_STATES = Set.of(
      "INITIALIZING", "SETTING_UP_TABLES", "RUNNING", "STOPPING", "QUEUED"
  );

  @Value("${databricks.workspace.url}")
  private String databricksHost;

  @Value("${databricks.token}")
  private String databricksToken;

  @Value("${databricks.user-email:cnaidu@dataeconomy.ai}")
  private String userEmail;

  private final HttpClient httpClient = HttpClient.newHttpClient();
  private final ObjectMapper mapper = new ObjectMapper();

  public void uploadScriptToWorkspace(String targetWorkspacePath, String pythonCode)
      throws Exception {
    int lastSlashIndex = targetWorkspacePath.lastIndexOf('/');
    if (lastSlashIndex > 0) {
      String parentDir = targetWorkspacePath.substring(0, lastSlashIndex);
      ensureDirectoryExists(parentDir);
    }

    String base64Script = Base64.getEncoder()
        .encodeToString(pythonCode.getBytes(StandardCharsets.UTF_8));

    Map<String, Object> payload = Map.of("path", targetWorkspacePath, "format", "SOURCE",
        "language", "PYTHON", "content", base64Script, "overwrite", true);

    sendPostRequest("/api/2.0/workspace/import", payload);
    log.info("Uploaded pipeline script to Workspace path: {}", targetWorkspacePath);
  }

  public void ensureDirectoryExists(String directoryPath) throws Exception {
    Map<String, Object> payload = Map.of("path", directoryPath);
    sendPostRequest("/api/2.0/workspace/mkdirs", payload);
    log.info("Ensured workspace directory exists: {}", directoryPath);
  }

  public String getOrCreateServerlessPipeline(String pipelineDisplayName, String targetCatalog,
      String targetSchema, String scriptPath) throws Exception {
    String baseName = pipelineDisplayName.startsWith("STTM Pipeline - ")
        ? pipelineDisplayName
        : "STTM Pipeline - " + pipelineDisplayName;

    HttpRequest listReq = HttpRequest.newBuilder().uri(URI.create(
            apiUrl("/api/2.0/pipelines?filter=" + URLEncoder.encode(
                "name LIKE '" + baseName + "%'", StandardCharsets.UTF_8))))
        .header("Authorization", "Bearer " + databricksToken).GET().build();

    HttpResponse<String> listRes = httpClient.send(listReq, HttpResponse.BodyHandlers.ofString());
    JsonNode statuses = mapper.readTree(listRes.body()).path("statuses");

    Map<String, Object> libraryEntry = Map.of("glob", Map.of("include", scriptPath));
    Map<String, Object> payload = Map.of("name", baseName, "catalog", targetCatalog, "schema",
        targetSchema, "serverless", true, "photon", true, "channel", "CURRENT", "continuous", false,
        "pipeline_type", "WORKSPACE", "libraries", List.of(libraryEntry));

    if (statuses.isArray() && !statuses.isEmpty()) {
      String existingPipelineId = statuses.get(0).path("pipeline_id").asText();
      log.info("Found existing pipeline ID: {}. Updating configuration...", existingPipelineId);

      HttpRequest updateReq = HttpRequest.newBuilder()
          .uri(URI.create(apiUrl("/api/2.0/pipelines/" + existingPipelineId)))
          .header("Authorization", "Bearer " + databricksToken)
          .header("Content-Type", "application/json")
          .PUT(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();

      httpClient.send(updateReq, HttpResponse.BodyHandlers.ofString());
      return existingPipelineId;
    }

    JsonNode createRes = sendPostRequest("/api/2.0/pipelines", payload);
    return createRes.path("pipeline_id").asText();
  }

  public String triggerPipelineRun(String pipelineId) throws Exception {
    stopActiveUpdateIfExists(pipelineId);

    JsonNode response = sendPostRequest("/api/2.0/pipelines/" + pipelineId + "/updates", Map.of());
    String updateId = response.path("update_id").asText();
    log.info("Triggered pipeline update run: {}", updateId);
    return updateId;
  }

  public String getUpdateState(String pipelineId, String updateId) throws Exception {
    JsonNode update = fetchUpdateNode(pipelineId, updateId);
    return readText(update, "state");
  }

  public String triggerPipelineDryRun(String pipelineId) throws Exception {
    stopActiveUpdateIfExists(pipelineId);

    Map<String, Object> payload = Map.of("validate_only", true);

    JsonNode response = sendPostRequest("/api/2.0/pipelines/" + pipelineId + "/updates", payload);
    String updateId = response.path("update_id").asText();
    log.info("Triggered Pipeline DRY RUN / Validation with Update ID: {}", updateId);
    return updateId;
  }

  public Map<String, Object> getDryRunStatus(String pipelineId, String updateId) throws Exception {
    JsonNode root = fetchUpdateRoot(pipelineId, updateId);

    if (root.has("error_code")) {
      String message = readText(root, "message");
      if (message.isBlank()) {
        message = readText(root, "error_code");
      }
      return buildDryRunStatus(pipelineId, updateId, "FAILED", false, message, List.of(message));
    }

    JsonNode update = root.has("update") ? root.path("update") : root;
    String state = readText(update, "state");
    if (state.isBlank()) {
      state = "UNKNOWN";
    }

    String errorMessage = extractUpdateError(update);
    List<String> diagnostics = new ArrayList<>();

    if (errorMessage.isBlank() && isFailureState(state)) {
      diagnostics = fetchUpdateEventDiagnostics(pipelineId, updateId);
      if (!diagnostics.isEmpty()) {
        errorMessage = String.join("\n\n", diagnostics);
      }
    }

    if (errorMessage.isBlank() && isFailureState(state)) {
      errorMessage =
          "Pipeline update reached state " + state + " but Databricks did not return a detailed error payload.";
    }

    boolean isValid = "COMPLETED".equalsIgnoreCase(state);
    return buildDryRunStatus(pipelineId, updateId, state, isValid, errorMessage, diagnostics);
  }

  private void stopActiveUpdateIfExists(String pipelineId) {
    try {
      HttpRequest request = HttpRequest.newBuilder()
          .uri(URI.create(apiUrl("/api/2.0/pipelines/" + pipelineId)))
          .header("Authorization", "Bearer " + databricksToken)
          .GET()
          .build();

      HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() >= 400) {
        return;
      }

      JsonNode root = mapper.readTree(response.body());
      String pipelineState = readText(root, "state");
      JsonNode latestUpdates = root.path("latest_updates");

      boolean isActive = ACTIVE_STATES.contains(pipelineState);
      if (!isActive && latestUpdates.isArray() && !latestUpdates.isEmpty()) {
        String updateState = readText(latestUpdates.path(0), "state");
        isActive = ACTIVE_STATES.contains(updateState);
      }

      if (isActive) {
        log.warn("Active update exists for pipeline {}. Stopping active update before initiating a new one...", pipelineId);
        sendPostRequest("/api/2.0/pipelines/" + pipelineId + "/stop", Map.of());
        waitForPipelineToHalt(pipelineId, 15);
      }
    } catch (Exception e) {
      log.warn("Could not check/stop active pipeline state for {}: {}", pipelineId, e.getMessage());
    }
  }

  private void waitForPipelineToHalt(String pipelineId, int maxWaitSeconds) {
    int elapsed = 0;
    while (elapsed < maxWaitSeconds) {
      try {
        Thread.sleep(2000);
        elapsed += 2;

        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create(apiUrl("/api/2.0/pipelines/" + pipelineId)))
            .header("Authorization", "Bearer " + databricksToken)
            .GET()
            .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 400) {
          return;
        }

        JsonNode root = mapper.readTree(response.body());
        String pipelineState = readText(root, "state");
        JsonNode latestUpdates = root.path("latest_updates");
        String updateState = latestUpdates.isArray() && !latestUpdates.isEmpty()
            ? readText(latestUpdates.path(0), "state")
            : "";

        if (!ACTIVE_STATES.contains(pipelineState) && !ACTIVE_STATES.contains(updateState)) {
          log.info("Pipeline {} transitioned out of active state successfully.", pipelineId);
          return;
        }
      } catch (InterruptedException ie) {
        Thread.currentThread().interrupt();
        return;
      } catch (Exception ignored) {
      }
    }
  }

  private Map<String, Object> buildDryRunStatus(String pipelineId, String updateId, String state,
      boolean isValid, String errorMessage, List<String> diagnostics) {
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("pipelineId", pipelineId);
    result.put("updateId", updateId);
    result.put("state", state);
    result.put("isValid", isValid);
    result.put("errorMessage", errorMessage == null ? "" : errorMessage);
    result.put("diagnostics", diagnostics == null ? List.of() : diagnostics);
    return result;
  }

  private JsonNode fetchUpdateRoot(String pipelineId, String updateId) throws Exception {
    HttpRequest request = HttpRequest.newBuilder().uri(
            URI.create(apiUrl("/api/2.0/pipelines/" + pipelineId + "/updates/" + updateId)))
        .header("Authorization", "Bearer " + databricksToken).GET().build();

    HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    String body = response.body();

    if (response.statusCode() >= 400) {
      log.warn("Databricks update lookup failed pipelineId={} updateId={} status={} body={}",
          pipelineId, updateId, response.statusCode(), truncate(body));
      throw new RuntimeException(
          "Databricks update lookup failed with HTTP " + response.statusCode() + ": "
              + truncate(body));
    }

    JsonNode root = mapper.readTree(body);
    JsonNode updateNode = root.has("update") ? root.path("update") : root;
    if (readText(updateNode, "state").isBlank()) {
      log.warn("Databricks update returned empty state pipelineId={} updateId={} body={}",
          pipelineId, updateId, truncate(body));
    }
    return root;
  }

  private JsonNode fetchUpdateNode(String pipelineId, String updateId) throws Exception {
    JsonNode root = fetchUpdateRoot(pipelineId, updateId);
    return root.has("update") ? root.path("update") : root;
  }

  private List<String> fetchUpdateEventDiagnostics(String pipelineId, String updateId)
      throws Exception {
    String filter = URLEncoder.encode("level in ('ERROR', 'WARN')", StandardCharsets.UTF_8);
    HttpRequest request = HttpRequest.newBuilder().uri(URI.create(
            apiUrl("/api/2.0/pipelines/" + pipelineId + "/events?max_results=100&filter=" + filter)))
        .header("Authorization", "Bearer " + databricksToken).GET().build();

    HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    if (response.statusCode() >= 400) {
      log.warn("Databricks pipeline events lookup failed pipelineId={} status={} body={}",
          pipelineId, response.statusCode(), truncate(response.body()));
      return List.of();
    }

    JsonNode events = mapper.readTree(response.body()).path("events");
    if (!events.isArray()) {
      return List.of();
    }

    List<String> lines = new ArrayList<>();
    for (JsonNode event : events) {
      String eventUpdateId = readText(event.path("origin"), "update_id");
      if (!updateId.equals(eventUpdateId)) {
        continue;
      }

      String level = readText(event, "level");
      String message = readText(event, "message");
      String exception = extractEventException(event.path("error"));

      StringBuilder line = new StringBuilder();
      if (!level.isBlank()) {
        line.append("[").append(level).append("] ");
      }
      if (!message.isBlank()) {
        line.append(message);
      }
      if (!exception.isBlank()) {
        if (line.length() > 0) {
          line.append("\n");
        }
        line.append(exception);
      }
      if (line.length() > 0) {
        lines.add(line.toString());
      }
    }

    return lines;
  }

  private String extractUpdateError(JsonNode update) {
    if (update == null || update.isMissingNode()) {
      return "";
    }

    String fatalMessage = readText(update.path("fatal_error"), "message");
    if (!fatalMessage.isBlank()) {
      return fatalMessage;
    }

    String fatalError = readText(update.path("fatal_error"), "error");
    if (!fatalError.isBlank()) {
      return fatalError;
    }

    String updateError = readText(update, "error");
    if (!updateError.isBlank()) {
      return updateError;
    }

    return readText(update, "message");
  }

  private String extractEventException(JsonNode errorNode) {
    if (errorNode == null || errorNode.isMissingNode() || !errorNode.has("exceptions")) {
      return "";
    }

    StringBuilder details = new StringBuilder();
    for (JsonNode exception : errorNode.path("exceptions")) {
      String className = readText(exception, "class_name");
      String message = readText(exception, "message");
      if (!className.isBlank() || !message.isBlank()) {
        if (details.length() > 0) {
          details.append("\n");
        }
        details.append(className);
        if (!message.isBlank()) {
          if (details.length() > 0 && !className.isBlank()) {
            details.append(": ");
          }
          details.append(message);
        }
      }
    }
    return details.toString();
  }

  private boolean isFailureState(String state) {
    return "FAILED".equalsIgnoreCase(state) || "CANCELED".equalsIgnoreCase(state);
  }

  private String readText(JsonNode node, String field) {
    if (node == null || node.isMissingNode()) {
      return "";
    }
    JsonNode value = node.get(field);
    if (value == null || value.isNull()) {
      return "";
    }
    return value.asText("").trim();
  }

  private String truncate(String value) {
    if (value == null) {
      return "";
    }
    return value.length() <= 500 ? value : value.substring(0, 500) + "...";
  }

  private String apiUrl(String path) {
    String host = databricksHost.endsWith("/")
        ? databricksHost.substring(0, databricksHost.length() - 1)
        : databricksHost;
    return host + path;
  }

  private JsonNode sendPostRequest(String endpoint, Map<String, Object> payload) throws Exception {
    HttpRequest request = HttpRequest.newBuilder().uri(URI.create(apiUrl(endpoint)))
        .header("Authorization", "Bearer " + databricksToken)
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();

    HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    if (response.statusCode() >= 400) {
      throw new RuntimeException("Databricks API Error: " + response.body());
    }
    return mapper.readTree(response.body());
  }
}