package com.de.governance.brd.service;


import com.de.governance.brd.exceptions.DatabricksMetadataException;
import com.de.governance.brd.model.DatabricksTableSchema;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

@Slf4j
@Service
public class DatabricksMetadataService {

  private final RestClient restClient;

  private final ObjectMapper objectMapper;

  public DatabricksMetadataService(RestClient.Builder restClientBuilder, ObjectMapper objectMapper,
      @Value("${databricks.host:${databricks.workspace.url:}}") String databricksHost,
      @Value("${databricks.token:${databricks.token:}}") String databricksToken

  ) {

    if (databricksHost == null || databricksHost.isBlank()) {

      throw new IllegalStateException("Configure databricks.host or databricks.base-url");
    }

    if (databricksToken == null || databricksToken.isBlank()) {

      throw new IllegalStateException("Configure databricks.token or databricks.access-token");
    }

    String normalizedHost = databricksHost.replaceAll("/+$", "");

    this.restClient = restClientBuilder

        .baseUrl(normalizedHost)

        .defaultHeaders(headers -> {

          headers.setBearerAuth(databricksToken.trim());

          headers.setAccept(List.of(MediaType.APPLICATION_JSON));
        })

        .build();

    this.objectMapper = objectMapper;
  }

  @Cacheable(cacheNames = "databricksTableSchemas", key = "#p0.trim().toLowerCase()", condition = "#p0 != null && !#p0.isBlank()", sync = true)
  public DatabricksTableSchema getTableSchema(String qualifiedTableName) {

    String normalizedTableName = validateQualifiedTableName(qualifiedTableName);

    log.info("Fetching Unity Catalog metadata for table '{}'", normalizedTableName);

    try {

      JsonNode response = restClient

          .get()

          .uri("/api/2.1/unity-catalog/tables/{tableName}", normalizedTableName)

          .retrieve()

          .body(JsonNode.class);

      if (response == null || response.isNull()) {

        throw new DatabricksMetadataException(

            normalizedTableName,

            "EMPTY_RESPONSE",

            "Databricks returned an empty table metadata response");
      }

      DatabricksTableSchema tableSchema = parseTableSchema(normalizedTableName, response);

      log.info(

          "Retrieved metadata for '{}': columns={}, primaryKeys={}, foreignKeys={}",

          tableSchema.qualifiedTableName(),

          tableSchema.columns().size(),

          tableSchema.primaryKeyColumns().size(),

          tableSchema.foreignKeys().size());

      return tableSchema;

    } catch (RestClientResponseException exception) {

      String errorMessage = extractDatabricksErrorMessage(exception);

      log.error(

          "Databricks metadata request failed for '{}': HTTP {}, message={}",

          normalizedTableName,

          exception.getStatusCode().value(),

          errorMessage);

      throw new DatabricksMetadataException(

          normalizedTableName,

          "HTTP_" + exception.getStatusCode().value(),

          errorMessage,

          exception);

    } catch (ResourceAccessException exception) {

      throw new DatabricksMetadataException(

          normalizedTableName,

          "CONNECTION_ERROR",

          "Could not connect to the Databricks workspace",

          exception);
    }
  }

  private DatabricksTableSchema parseTableSchema(

      String requestedTableName,

      JsonNode table

  ) {

    String[] requestedParts = requestedTableName.split("\\.", -1);

    String actualTableName = textOrDefault(

        table,

        "full_name",

        requestedTableName);

    if (!actualTableName.equalsIgnoreCase(requestedTableName)) {

      throw new DatabricksMetadataException(

          requestedTableName,

          "TABLE_NAME_MISMATCH",

          "Requested table '%s' but Databricks returned '%s'".formatted(requestedTableName,
              actualTableName));
    }

    List<DatabricksTableSchema.ColumnMetadata> columns = extractColumns(requestedTableName,
        table.path("columns"));

    List<String> primaryKeyColumns = extractPrimaryKeyColumns(table.path("table_constraints"));

    List<DatabricksTableSchema.ForeignKeyMetadata> foreignKeys = extractForeignKeys(
        table.path("table_constraints"));

    return new DatabricksTableSchema(

        actualTableName,

        textOrDefault(table, "catalog_name", requestedParts[0]),

        textOrDefault(table, "schema_name", requestedParts[1]),

        textOrDefault(table, "name", requestedParts[2]),

        textOrNull(table, "table_type"),

        textOrNull(table, "comment"),

        columns,

        primaryKeyColumns,

        foreignKeys);
  }

  private List<DatabricksTableSchema.ColumnMetadata> extractColumns(

      String qualifiedTableName,

      JsonNode columnsNode

  ) {

    if (!columnsNode.isArray() || columnsNode.isEmpty()) {

      throw new DatabricksMetadataException(

          qualifiedTableName,

          "NO_COLUMN_METADATA",

          "Databricks did not return any columns for the table");
    }

    List<DatabricksTableSchema.ColumnMetadata> columns = new ArrayList<>();

    Set<String> uniqueColumnNames = new HashSet<>();

    int fallbackPosition = 0;

    for (JsonNode column : columnsNode) {

      String columnName = textOrNull(column, "name");

      if (columnName == null || columnName.isBlank()) {

        throw new DatabricksMetadataException(

            qualifiedTableName,

            "INVALID_COLUMN_METADATA",

            "A source column does not have a name");
      }

      String normalizedColumnName = columnName.toLowerCase(Locale.ROOT);

      if (!uniqueColumnNames.add(normalizedColumnName)) {

        throw new DatabricksMetadataException(

            qualifiedTableName,

            "DUPLICATE_COLUMN",

            "Duplicate source column returned: " + columnName);
      }

      String dataType = textOrNull(column, "type_text");

      if (dataType == null || dataType.isBlank()) {

        dataType = textOrNull(column, "type_name");
      }

      if (dataType == null || dataType.isBlank()) {

        throw new DatabricksMetadataException(

            qualifiedTableName,

            "MISSING_COLUMN_TYPE",

            "Column '%s' does not have a data type".formatted(columnName));
      }

      boolean nullable =

          !column.hasNonNull("nullable")

              || column.path("nullable").asBoolean(true);

      int position = column

          .path("position")

          .asInt(fallbackPosition);

      columns.add(

          new DatabricksTableSchema.ColumnMetadata(

              columnName,

              dataType,

              nullable,

              textOrNull(column, "comment"),

              position));

      fallbackPosition++;
    }

    return List.copyOf(columns);
  }

  private List<String> extractPrimaryKeyColumns(JsonNode constraints) {

    if (!constraints.isArray()) {

      return List.of();
    }

    List<String> primaryKeys = new ArrayList<>();

    for (JsonNode constraint : constraints) {

      JsonNode primaryKey = constraint.path("primary_key_constraint");

      if (primaryKey.isMissingNode() || primaryKey.isNull()) {

        continue;
      }

      JsonNode childColumns = primaryKey.path("child_columns");

      if (!childColumns.isArray()) {

        continue;
      }

      for (JsonNode childColumn : childColumns) {

        String columnName = childColumn.asText("");

        if (!columnName.isBlank()) {

          primaryKeys.add(columnName);
        }
      }
    }

    return List.copyOf(primaryKeys);
  }

  private List<DatabricksTableSchema.ForeignKeyMetadata> extractForeignKeys(JsonNode constraints) {

    if (!constraints.isArray()) {

      return List.of();
    }

    List<DatabricksTableSchema.ForeignKeyMetadata> foreignKeys = new ArrayList<>();

    for (JsonNode constraint : constraints) {

      JsonNode foreignKey = constraint.path("foreign_key_constraint");

      if (foreignKey.isMissingNode() || foreignKey.isNull()) {

        continue;
      }

      foreignKeys.add(

          new DatabricksTableSchema.ForeignKeyMetadata(

              textOrNull(foreignKey, "name"),

              extractStringArray(foreignKey.path("child_columns")),

              textOrNull(foreignKey, "parent_table"),

              extractStringArray(foreignKey.path("parent_columns"))));
    }

    return List.copyOf(foreignKeys);
  }

  private List<String> extractStringArray(JsonNode values) {

    if (!values.isArray()) {

      return List.of();
    }

    List<String> result = new ArrayList<>();

    for (JsonNode value : values) {

      String text = value.asText("");

      if (!text.isBlank()) {

        result.add(text);
      }
    }

    return List.copyOf(result);
  }

  private String validateQualifiedTableName(String qualifiedTableName) {

    if (qualifiedTableName == null || qualifiedTableName.isBlank()) {

      throw new IllegalArgumentException("Databricks table name must not be blank");
    }

    String normalized = qualifiedTableName.trim();

    String[] components = normalized.split("\\.", -1);

    if (components.length != 3) {

      throw new IllegalArgumentException(

          "Expected a fully qualified table name in the format " + "catalog.schema.table: "
              + qualifiedTableName);
    }

    for (String component : components) {

      if (

          component.isBlank()

              || component.contains("/")

              || component.contains("\\")

              || component.contains("?")

              || component.contains("#")

      ) {

        throw new IllegalArgumentException(

            "Invalid Databricks table identifier: " + qualifiedTableName);
      }
    }

    return normalized;
  }

  private String extractDatabricksErrorMessage(RestClientResponseException exception) {

    String responseBody = exception.getResponseBodyAsString();

    if (responseBody == null || responseBody.isBlank()) {
      return "Databricks request failed with HTTP " + exception.getStatusCode().value();
    }

    try {

      JsonNode error = objectMapper.readTree(responseBody);

      String message = error

          .path("message")

          .asText("");

      if (!message.isBlank()) {

        return message;
      }

    } catch (Exception ignored) {

      // Databricks did not return a structured JSON error.
    }

    return "Databricks request failed with HTTP " + exception.getStatusCode().value();
  }

  private String textOrNull(

      JsonNode node,

      String field

  ) {

    JsonNode value = node.path(field);

    if (value.isMissingNode() || value.isNull()) {

      return null;
    }

    String text = value.asText();

    return text.isBlank() ? null : text;
  }

  private String textOrDefault(

      JsonNode node,

      String field,

      String defaultValue

  ) {

    String value = textOrNull(node, field);

    return value == null ? defaultValue : value;
  }
}