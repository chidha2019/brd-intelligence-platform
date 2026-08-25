package com.de.governance.brd.databricks;

import com.de.governance.brd.model.TableGridResponse;
import com.de.governance.brd.model.TableGridResponse.GridColumn;
import com.de.governance.brd.model.TargetCoordinates;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class DatabricksSqlStatementService {

  @Value("${databricks.workspace.url}")
  private String databricksHost;

  @Value("${databricks.token}")
  private String databricksToken;

  @Value("${databricks.sql-warehouse-id}")
  private String warehouseId;

  private final HttpClient httpClient = HttpClient.newHttpClient();

  private final ObjectMapper mapper = new ObjectMapper();

  public TableGridResponse fetchTableResults(String pipelineId, int limit) throws Exception {

    TargetCoordinates targetCoordinatesFromPipeline = getTargetCoordinatesFromPipeline(pipelineId);

    log.info("Fetching table results from pipeline {}", pipelineId);

    log.info(" targetCoordinatesFromPipeline.qualifiedTable -> {} ",
        targetCoordinatesFromPipeline.qualifiedTable());

    log.info(" warehouseId -> {} ", warehouseId);

    String sqlQuery = String.format("SELECT * FROM %s LIMIT %d",
        targetCoordinatesFromPipeline.qualifiedTable(), limit);

    Map<String, Object> payload = Map.of("warehouse_id", warehouseId, "statement", sqlQuery,
        "wait_timeout", "30s", "disposition", "INLINE");

    HttpRequest request = HttpRequest.newBuilder()
        .uri(URI.create(apiUrl("/api/2.0/sql/statements")))
        .header("Authorization", "Bearer " + databricksToken)
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();

    HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    if (response.statusCode() >= 400) {
      throw new RuntimeException("SQL Execution Error: " + response.body());
    }

    return parseStatementResponse(targetCoordinatesFromPipeline.qualifiedTable(), response.body());
  }

  public List<Map<String, Object>> executeQuery(String sqlQuery) throws Exception {
    Map<String, Object> payload = Map.of("warehouse_id", warehouseId, "statement", sqlQuery,
        "wait_timeout", "30s", "disposition", "INLINE");

    HttpRequest request = HttpRequest.newBuilder()
        .uri(URI.create(apiUrl("/api/2.0/sql/statements")))
        .header("Authorization", "Bearer " + databricksToken)
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build();

    HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    if (response.statusCode() >= 400) {
      throw new RuntimeException("SQL Execution Error: " + response.body());
    }
    return parseRows(response.body());
  }

  private TableGridResponse parseStatementResponse(String tableName, String responseBody)
      throws Exception {

    JsonNode root = mapper.readTree(responseBody);

    JsonNode schemaColumns = root.path("manifest").path("schema").path("columns");

    JsonNode dataArray = root.path("result").path("data_array");

    List<GridColumn> columns = new ArrayList<>();
    List<String> columnNames = new ArrayList<>();

    // 1. Extract dynamic column definitions
    for (JsonNode col : schemaColumns) {
      String colName = col.path("name").asText();
      String colType = col.path("type_text").asText();

      columnNames.add(colName);
      columns.add(new GridColumn(colName, formatHeaderName(colName), colType));
    }

    // 2. Map 2D data rows into Key-Value row objects
    List<Map<String, Object>> rows = new ArrayList<>();
    for (JsonNode rowNode : dataArray) {
      Map<String, Object> rowMap = new LinkedHashMap<>();
      for (int i = 0; i < columnNames.size(); i++) {
        JsonNode cell = rowNode.get(i);
        rowMap.put(columnNames.get(i), cell.isNull() ? null : cell.asText());
      }
      rows.add(rowMap);
    }

    return TableGridResponse.builder().qualifiedTable(tableName).totalRows(rows.size())
        .columns(columns).rows(rows).build();
  }

  private List<Map<String, Object>> parseRows(String responseBody) throws Exception {
    JsonNode root = mapper.readTree(responseBody);
    JsonNode schemaColumns = root.path("manifest").path("schema").path("columns");
    JsonNode dataArray = root.path("result").path("data_array");
    List<String> columnNames = new ArrayList<>();
    for (JsonNode col : schemaColumns) {
      columnNames.add(col.path("name").asText());
    }
    List<Map<String, Object>> rows = new ArrayList<>();
    for (JsonNode rowNode : dataArray) {
      Map<String, Object> rowMap = new LinkedHashMap<>();
      for (int i = 0; i < columnNames.size(); i++) {
        JsonNode cell = rowNode.get(i);
        rowMap.put(columnNames.get(i), cell == null || cell.isNull() ? null : cell.asText());
      }
      rows.add(rowMap);
    }
    return rows;
  }

  private String formatHeaderName(String fieldName) {
    return Arrays.stream(fieldName.split("_")).filter(s -> !s.isBlank())
        .map(s -> Character.toUpperCase(s.charAt(0)) + s.substring(1).toLowerCase())
        .reduce((a, b) -> a + " " + b).orElse(fieldName);
  }

  public TargetCoordinates getTargetCoordinatesFromPipeline(String pipelineId) throws Exception {
    HttpRequest request = HttpRequest.newBuilder()
        .uri(URI.create(apiUrl("/api/2.0/pipelines/" + pipelineId)))
        .header("Authorization", "Bearer " + databricksToken).GET().build();

    HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
    JsonNode root = mapper.readTree(response.body());
    JsonNode spec = root.path("spec");

    // 1. Catalog extraction (default fallback if missing)
    String catalog = spec.path("catalog").asText("customer360_demo");

    // 2. Schema extraction: check "schema" (Unity Catalog) -> "target" (Legacy DLT) -> fallback "gold"
    String schema = spec.path("schema").asText("");
    if (schema.isBlank()) {
      schema = spec.path("target").asText("gold");
    }

    // 3. Extract table name from libraries (most reliable)
    String tableName = extractTableNameFromLibraries(spec);

    // 4. Fallback: Extract and sanitize from pipeline display name if libraries wasn't present
    if (tableName == null || tableName.isBlank()) {
      String pipelineName = spec.path("name").asText(root.path("name").asText(""));
      tableName = sanitizePipelineNameToTableName(pipelineName);
    }

    // Final default failsafe
    if (tableName.isBlank()) {
      tableName = "active_customer_summary";
    }

    String qualifiedTable = String.format("%s.%s.%s", catalog, schema, tableName);
    log.info("Resolved targetCoordinatesFromPipeline.qualifiedTable -> {}", qualifiedTable);

    return new TargetCoordinates(catalog, schema, tableName, qualifiedTable);
  }

  /**
   * Extracts table name from the DLT file or notebook library path: e.g.
   * "/.../generated_pipelines/active_customer_summary.py" -> "active_customer_summary"
   */
  private String extractTableNameFromLibraries(JsonNode spec) {
    JsonNode libraries = spec.path("libraries");
    if (!libraries.isArray() || libraries.isEmpty()) {
      return null;
    }

    for (JsonNode lib : libraries) {
      String filePath = lib.path("file").path("path").asText("");
      if (filePath.isBlank()) {
        filePath = lib.path("notebook").path("path").asText("");
      }
      if (filePath.isBlank()) {
        filePath = lib.path("glob").path("include").asText("");
      }

      if (!filePath.isBlank()) {
        String normalized = filePath.replace("\\", "/");
        String fileName = normalized.substring(normalized.lastIndexOf('/') + 1);
        if (fileName.contains("*")) {
          continue;
        }
        return fileName.replaceAll("\\.py$", "").trim();
      }
    }
    return null;
  }

  /**
   * Strips display prefixes (e.g., "STTM Pipeline - ", timestamps) and normalizes to snake_case.
   */
  private String sanitizePipelineNameToTableName(String pipelineName) {
    if (pipelineName == null || pipelineName.isBlank()) {
      return "";
    }

    return pipelineName.replaceAll("(?i)^.*?pipeline\\s*[-_:]\\s*",
            "") // Strips "STTM Pipeline - " case-insensitively
        .replaceAll("\\s+\\d{4}[-_/].*$", "")            // Strips trailing date/timestamp formats
        .trim()
        .replaceAll("[\\s-]+", "_")                      // Replaces spaces/hyphens with snake_case
        .toLowerCase(Locale.ROOT);
  }

  private String apiUrl(String path) {
    String host = databricksHost.endsWith("/")
        ? databricksHost.substring(0, databricksHost.length() - 1)
        : databricksHost;
    return host + path;
  }

}