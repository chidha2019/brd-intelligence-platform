package com.de.governance.brd.semantic;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.langchain4j.agent.tool.Tool;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Slf4j
@Component
public class DatabricksCatalogTool {

  private final HttpClient httpClient = HttpClient.newHttpClient();
  private final ObjectMapper mapper = new ObjectMapper();
  // In-memory catalog index
  private final List<String> cachedFullTableNames = Collections.synchronizedList(new ArrayList<>());
  private final AtomicBoolean isIndexed = new AtomicBoolean(false);
  @Value("${databricks.workspace.url}")
  private String workspaceUrl;
  @Value("${databricks.token}")
  private String token;

  @Tool("Searches Databricks Unity Catalog across all catalogs and schemas to check if a physical table exists.")
  public String checkPhysicalTable(String tableName) {
    // 1. Ensure table inventory is loaded once
    ensureWorkspaceIndexed();

    String normalizedTarget = tableName.toLowerCase().trim();

    // 2. Instant sub-millisecond lookup in memory
    List<String> matches = cachedFullTableNames.stream()
        .filter(fullName -> {
          String[] parts = fullName.split("\\.");
          String actualTableName = parts[parts.length - 1];
          return actualTableName.equalsIgnoreCase(normalizedTarget) || fullName.equalsIgnoreCase(
              normalizedTarget);
        })
        .toList();

    if (!matches.isEmpty()) {
      return String.format("EXISTS | Table '%s' found in: %s", tableName,
          String.join(", ", matches));
    } else {
      return String.format(
          "NOT_FOUND | Table '%s' does not exist in any accessible catalog or schema.", tableName);
    }
  }

  private void ensureWorkspaceIndexed() {
    if (!isIndexed.get()) {
      synchronized (cachedFullTableNames) {
        if (!isIndexed.get()) {
          log.info("--> Initializing One-Time Databricks Workspace Table Index...");
          cachedFullTableNames.clear();
          cachedFullTableNames.addAll(loadAllWorkspaceTables());
          isIndexed.set(true);
          log.info("--> Workspace Index Complete: Indexed {} total tables across catalogs.",
              cachedFullTableNames.size());
        }
      }
    }
  }

  private List<String> loadAllWorkspaceTables() {
    List<String> allTables = new ArrayList<>();
    String cleanUrl = workspaceUrl.replaceAll("/+$", "");

    try {
      List<String> catalogs = fetchCatalogs(cleanUrl);
      log.info("Discovered {} catalogs in workspace: {}", catalogs.size(), catalogs);

      for (String catalog : catalogs) {
        if ("system".equalsIgnoreCase(catalog) || "information_schema".equalsIgnoreCase(catalog)
            || "__databricks_internal".equalsIgnoreCase(catalog)) {
          continue;
        }

        List<String> schemas = fetchSchemas(cleanUrl, catalog);
        for (String schema : schemas) {
          if ("information_schema".equalsIgnoreCase(schema)) {
            continue;
          }

          List<String> tables = fetchTables(cleanUrl, catalog, schema);
          for (String table : tables) {
            allTables.add(String.format("%s.%s.%s", catalog, schema, table).toLowerCase());
          }
        }
      }
    } catch (Exception e) {
      log.error("Exception occurred during Databricks discovery", e);
    }

    return allTables;
  }

  private List<String> fetchCatalogs(String baseUrl) {
    List<String> result = new ArrayList<>();
    JsonNode root = executeGet(baseUrl + "/api/2.1/unity-catalog/catalogs");
    if (root != null && root.path("catalogs").isArray()) {
      for (JsonNode cat : root.path("catalogs")) {
        result.add(cat.path("name").asText());
      }
    }
    return result;
  }

  private List<String> fetchSchemas(String baseUrl, String catalogName) {
    List<String> result = new ArrayList<>();
    JsonNode root = executeGet(
        baseUrl + "/api/2.1/unity-catalog/schemas?catalog_name=" + catalogName);
    if (root != null && root.path("schemas").isArray()) {
      for (JsonNode sch : root.path("schemas")) {
        result.add(sch.path("name").asText());
      }
    }
    return result;
  }

  private List<String> fetchTables(String baseUrl, String catalogName, String schemaName) {
    List<String> result = new ArrayList<>();
    JsonNode root = executeGet(
        String.format("%s/api/2.1/unity-catalog/tables?catalog_name=%s&schema_name=%s",
            baseUrl, catalogName, schemaName));
    if (root != null && root.path("tables").isArray()) {
      for (JsonNode tbl : root.path("tables")) {
        result.add(tbl.path("name").asText());
      }
    }
    return result;
  }

  private JsonNode executeGet(String endpoint) {
    try {
      HttpRequest request = HttpRequest.newBuilder()
          .uri(URI.create(endpoint))
          .header("Authorization", "Bearer " + token)
          .header("Accept", "application/json")
          .GET()
          .build();

      HttpResponse<String> response = httpClient.send(request,
          HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() == 200) {
        return mapper.readTree(response.body());
      }
    } catch (Exception e) {
      log.error("HTTP GET failed for: {}", endpoint, e);
    }
    return null;
  }
}