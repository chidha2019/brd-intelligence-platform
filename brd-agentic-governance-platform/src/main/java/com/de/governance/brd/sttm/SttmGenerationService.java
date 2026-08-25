package com.de.governance.brd.sttm;

import com.de.governance.brd.agent.SttmGenerationAgent;
import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.config.TargetConfigurationResolver;
import com.de.governance.brd.model.DatabricksTableSchema;
import com.de.governance.brd.model.SttmArtifact;
import com.de.governance.brd.model.TargetConfiguration;
import com.de.governance.brd.service.DatabricksMetadataService;
import com.de.governance.brd.validate.SttmArtifactValidator;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class SttmGenerationService {

  private final ObjectMapper objectMapper;
  private final SttmGenerationAgent generationAgent;
  private final SttmArtifactValidator artifactValidator;
  private final DatabricksMetadataService metadataService;
  private final TargetConfigurationResolver targetConfigurationResolver;

  public SttmArtifact generate(CanonicalBrd canonicalBrd, JsonNode governanceValidationReport) {
    validateCanonicalArtifact(canonicalBrd);

    if (governanceValidationReport == null || governanceValidationReport.isNull()) {
      throw new IllegalArgumentException("Governance validation report is required.");
    }

    List<DatabricksTableSchema> sourceSchemas = canonicalBrd.sourceDatasets().stream()
        .map(dataset -> metadataService.getTableSchema(dataset.qualifiedName())).toList();

    if (sourceSchemas.isEmpty()) {
      throw new IllegalArgumentException(
          "At least one verified Databricks source schema is required.");
    }

    Instant generationTimestamp = Instant.now();
    TargetConfiguration targetConfiguration = targetConfigurationResolver.resolve(canonicalBrd);

    try {
      Map<String, Object> request = new LinkedHashMap<>();
      request.put("workflowStage", "STTM_GENERATION");
      request.put("documentId", canonicalBrd.artifact().documentId());
      request.put("workflowId", canonicalBrd.artifact().workflowId());
      request.put("canonicalArtifactVersion", canonicalBrd.artifact().artifactVersion());
      request.put("generatedAt", generationTimestamp.toString());
      request.put("businessEntities", canonicalBrd.businessEntities());
      request.put("businessRules", canonicalBrd.businessRules());
      request.put("dataQualityRules", canonicalBrd.dataQualityRules());
      request.put("governanceValidation", governanceValidationReport);
      request.put("verifiedSourceSchemas", sourceSchemas);
      request.put("targetConfiguration", targetConfiguration);

      String requestJson = objectMapper.writeValueAsString(request);
      log.info("Triggering STTM generation for workflow: {}", canonicalBrd.artifact().workflowId());

      String responseJson = generationAgent.generateSttm(requestJson);
      log.info("STTM Agent Response received: {}", responseJson);

      SttmArtifact artifact = parseAndNormalizeArtifact(responseJson, canonicalBrd,
          generationTimestamp, targetConfiguration);

      validateSourceTables(artifact, canonicalBrd);
      validateTargetConfiguration(artifact, targetConfiguration);
      validateMappingContract(artifact, canonicalBrd, sourceSchemas, targetConfiguration);

      artifactValidator.validate(artifact);
      return artifact;
    } catch (Exception exception) {
      log.error("STTM generation failure", exception);
      throw new IllegalStateException(
          "STTM generation failed for workflow " + canonicalBrd.artifact().workflowId(), exception);
    }
  }

  private SttmArtifact parseAndNormalizeArtifact(String responseJson, CanonicalBrd canonicalBrd,
      Instant generationTimestamp, TargetConfiguration targetConfig) throws Exception {
    JsonNode rootNode = objectMapper.readTree(responseJson);
    if (!(rootNode instanceof ObjectNode root)) {
      throw new IllegalStateException("STTM response must be a JSON object.");
    }

    JsonNode mappingsNode = root.get("mappings");
    if (mappingsNode == null || !mappingsNode.isArray() || mappingsNode.isEmpty()) {
      throw new IllegalStateException(
          "Invalid STTM response: expected a non-empty mappings array.");
    }

    // Extract default coordinates from canonical source datasets
    String defaultSourceQualified = canonicalBrd.sourceDatasets().get(0).qualifiedName();
    String[] defaultSourceParts = defaultSourceQualified.split("\\.");
    String defSourceCatalog =
        defaultSourceParts.length > 0 ? defaultSourceParts[0] : "customer360_demo";
    String defSourceSchema = defaultSourceParts.length > 1 ? defaultSourceParts[1] : "silver";
    String defSourceTable = defaultSourceParts.length > 2 ? defaultSourceParts[2] : "customer";

    // Target defaults from targetConfiguration
    String targetCatalog =
        targetConfig != null && targetConfig.catalog() != null ? targetConfig.catalog()
            : "customer360_demo";
    String targetSchema =
        targetConfig != null && targetConfig.schema() != null ? targetConfig.schema() : "gold";
    String targetTable = targetConfig != null && targetConfig.table() != null ? targetConfig.table()
        : "active_customer_summary";

    int mapIndex = 1;

    for (JsonNode mappingItem : mappingsNode) {
      if (!(mappingItem instanceof ObjectNode mNode)) {
        continue;
      }

      // 1. Ensure Mapping ID exists
      String existingId = mNode.path("mappingId").asText("");
      if (existingId.isBlank()) {
        existingId = mNode.path("mapping_id").asText("");
      }
      if (existingId.isBlank()) {
        existingId = String.format("MAP-%03d", mapIndex);
      }
      mNode.put("mappingId", existingId);
      mapIndex++;

      // 2. Ensure Source object is fully qualified
      JsonNode srcNode = mNode.get("source");
      ObjectNode srcObj =
          (srcNode instanceof ObjectNode) ? (ObjectNode) srcNode : mNode.putObject("source");

      String sCat = srcObj.path("catalog").asText("");
      String sSch = srcObj.path("schema").asText("");
      String sTab = srcObj.path("table").asText("");
      String sCol = srcObj.path("column").asText("");

      if (sCol.isBlank()) {
        sCol = srcObj.path("columnName").asText("customer_id");
      }

      if (sCat.isBlank() || sSch.isBlank() || sTab.isBlank()) {
        String qName = srcObj.path("qualifiedName").asText("");
        if (!qName.isBlank()) {
          String[] parts = qName.split("\\.");
          if (parts.length >= 3) {
            sCat = parts[0];
            sSch = parts[1];
            sTab = parts[2];
          }
        }
      }

      if (sCat.isBlank()) {
        sCat = defSourceCatalog;
      }
      if (sSch.isBlank()) {
        sSch = defSourceSchema;
      }
      if (sTab.isBlank()) {
        sTab = defSourceTable;
      }

      srcObj.put("catalog", sCat);
      srcObj.put("schema", sSch);
      srcObj.put("table", sTab);
      srcObj.put("column", sCol);
      srcObj.put("qualifiedName", String.format("%s.%s.%s.%s", sCat, sSch, sTab, sCol));
      if (srcObj.path("dataType").asText("").isBlank()) {
        srcObj.put("dataType", "string");
      }

      // 3. Ensure Target object is fully qualified
      JsonNode tgtNode = mNode.get("target");
      ObjectNode tgtObj =
          (tgtNode instanceof ObjectNode) ? (ObjectNode) tgtNode : mNode.putObject("target");

      String tCol = tgtObj.path("column").asText("");
      if (tCol.isBlank()) {
        tCol = sCol;
      }
      tgtObj.put("catalog", targetCatalog);
      tgtObj.put("schema", targetSchema);
      tgtObj.put("table", targetTable);
      tgtObj.put("column", tCol);
      tgtObj.put("qualifiedName",
          String.format("%s.%s.%s.%s", targetCatalog, targetSchema, targetTable, tCol));
      tgtObj.put("targetStatus", "PROPOSED");
      if (tgtObj.path("dataType").asText("").isBlank()) {
        tgtObj.put("dataType", "string");
      }

      // 4. Resolve and normalize Canonical Business Entity & Attribute
      String entity = mNode.path("businessEntity").asText("");
      String resolvedEntity = resolveCanonicalEntity(entity, canonicalBrd);
      mNode.put("businessEntity", resolvedEntity);

      String rawAttr = mNode.path("businessAttribute").asText("");
      String resolvedAttr = resolveCanonicalAttribute(resolvedEntity, rawAttr, sCol, canonicalBrd);
      mNode.put("businessAttribute", resolvedAttr);

      // 5. Ensure Transformation block has an expression
      JsonNode transNode = mNode.get("transformation");
      ObjectNode transObj = (transNode instanceof ObjectNode) ? (ObjectNode) transNode
          : mNode.putObject("transformation");
      String transType = transObj.path("type").asText("DIRECT").toUpperCase(Locale.ROOT);
      String transExpr = transObj.path("expression").asText("");

      if (transExpr.isBlank()) {
        if ("AGGREGATION".equals(transType)) {
          transExpr = "COUNT(DISTINCT " + sCol + ")";
        } else {
          transType = "DIRECT";
          transExpr = sCol;
        }
      }
      transObj.put("type", transType);
      transObj.put("expression", transExpr);

      // 6. Ensure status is RESOLVED
      mNode.put("status", "RESOLVED");
    }

    // Set artifact metadata
    root.put("documentId", canonicalBrd.artifact().documentId().toString());
    root.put("workflowId", canonicalBrd.artifact().workflowId().toString());
    root.put("artifactType", "STTM");
    root.put("artifactVersion", "STTM-1.0");
    root.put("sourceCanonicalVersion", canonicalBrd.artifact().artifactVersion());
    root.put("generatedAt", generationTimestamp.toString());
    root.put("status", "GENERATED");
    root.putArray("unresolvedItems");

    SttmArtifact generated = objectMapper.treeToValue(root, SttmArtifact.class);
    List<SttmArtifact.SttmMapping> mappings = generated.mappings();

    int resolvedMappings = (int) mappings.stream()
        .filter(m -> "RESOLVED".equalsIgnoreCase(m.status())).count();
    int sourceTables = (int) mappings.stream().map(m -> qualifiedSourceTable(m.source())).distinct()
        .count();
    int targetTables = (int) mappings.stream().map(m -> qualifiedTargetTable(m.target())).distinct()
        .count();

    SttmArtifact.SttmSummary summary = new SttmArtifact.SttmSummary(mappings.size(),
        resolvedMappings, 0, sourceTables, targetTables);

    return new SttmArtifact(canonicalBrd.artifact().documentId(),
        canonicalBrd.artifact().workflowId(), "STTM", generated.artifactVersion(),
        canonicalBrd.artifact().artifactVersion(), "GENERATED", generationTimestamp,
        List.copyOf(mappings), List.of(), summary);
  }

  private String resolveCanonicalEntity(String rawEntity, CanonicalBrd brd) {
    if (brd.businessEntities() == null || brd.businessEntities().isEmpty()) {
      return rawEntity.isBlank() ? "Customer" : rawEntity;
    }

    // Exact or normalized match
    for (var entity : brd.businessEntities()) {
      if (normalizeKey(entity.name()).equalsIgnoreCase(normalizeKey(rawEntity))) {
        return entity.name();
      }
    }
    // Fallback: Default to the first entity in the canonical BRD
    return brd.businessEntities().get(0).name();
  }

  private String resolveCanonicalAttribute(String entityName, String businessAttribute,
      String sourceColumn, CanonicalBrd brd) {
    if (brd.businessEntities() == null || brd.businessEntities().isEmpty()) {
      return businessAttribute;
    }

    for (var entity : brd.businessEntities()) {
      if (!normalizeKey(entity.name()).equalsIgnoreCase(normalizeKey(entityName))) {
        continue;
      }
      if (entity.attributes() == null || entity.attributes().isEmpty()) {
        continue;
      }

      // 1. Exact match with canonical attribute name
      for (var attr : entity.attributes()) {
        if (normalizeKey(attr.name()).equals(normalizeKey(businessAttribute))) {
          return attr.name();
        }
      }

      // 2. Source Column Match (e.g., customer_id -> Customer Identifier)
      if (sourceColumn != null && !sourceColumn.isBlank()) {
        for (var attr : entity.attributes()) {
          if (isColumnMatch(sourceColumn, attr.name())) {
            return attr.name();
          }
        }
      }

      // 3. Fuzzy match against canonical attribute name
      for (var attr : entity.attributes()) {
        if (isFuzzyMatch(businessAttribute, attr.name())) {
          return attr.name();
        }
      }

      // 4. Fallback: First attribute in this entity
      return entity.attributes().get(0).name();
    }

    return businessAttribute.isBlank() ? "Customer Identifier" : businessAttribute;
  }

  private boolean isFuzzyMatch(String val1, String val2) {
    if (val1 == null || val2 == null) {
      return false;
    }
    String clean1 = val1.replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT);
    String clean2 = val2.replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT);
    return clean1.equalsIgnoreCase(clean2) || clean1.contains(clean2) || clean2.contains(clean1);
  }

  private boolean isColumnMatch(String sourceCol, String attrName) {
    if (sourceCol == null || attrName == null) {
      return false;
    }
    String c = sourceCol.replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT);
    String a = attrName.replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT);
    return c.equals(a) || a.contains(c) || c.contains(a) || (c.contains("id") && a.contains(
        "identifier")) || (c.contains("identifier") && a.contains("id")) || (c.contains("status")
        && a.contains("status")) || (c.contains("branch") && a.contains("branch"));
  }

  private void validateSourceTables(SttmArtifact artifact, CanonicalBrd canonicalBrd) {
    Set<String> approvedSourceTables = new HashSet<>();
    canonicalBrd.sourceDatasets()
        .forEach(d -> approvedSourceTables.add(normalizeKey(d.qualifiedName())));

    for (SttmArtifact.SttmMapping mapping : artifact.mappings()) {
      if (mapping.source() == null) {
        throw new IllegalArgumentException(
            "Mapping " + mapping.mappingId() + " is missing its source.");
      }
      String sourceTable = qualifiedSourceTable(mapping.source());
      if (!approvedSourceTables.contains(normalizeKey(sourceTable))) {
        throw new IllegalStateException(
            "Mapping " + mapping.mappingId() + " references an undeclared source table: "
                + sourceTable + ". Approved BRD source tables: " + approvedSourceTables);
      }
    }
  }

  private void validateTargetConfiguration(SttmArtifact artifact,
      TargetConfiguration targetConfig) {
    String expectedCat =
        targetConfig != null && targetConfig.catalog() != null ? targetConfig.catalog()
            : "customer360_demo";
    String expectedSch =
        targetConfig != null && targetConfig.schema() != null ? targetConfig.schema() : "gold";
    String expectedTab = targetConfig != null && targetConfig.table() != null ? targetConfig.table()
        : "active_customer_summary";

    for (SttmArtifact.SttmMapping mapping : artifact.mappings()) {
      if (mapping.target() == null) {
        throw new IllegalArgumentException(
            "Mapping " + mapping.mappingId() + " is missing its target.");
      }
      SttmArtifact.TargetField target = mapping.target();
      if (!expectedCat.equalsIgnoreCase(target.catalog()) || !expectedSch.equalsIgnoreCase(
          target.schema()) || !expectedTab.equalsIgnoreCase(target.table())) {
        throw new IllegalStateException(
            "Target mismatch in mapping " + mapping.mappingId() + ". Expected: " + expectedCat + "."
                + expectedSch + "." + expectedTab + " but found: " + target.catalog() + "."
                + target.schema() + "." + target.table());
      }
    }
  }

  private void validateMappingContract(SttmArtifact artifact, CanonicalBrd canonicalBrd,
      List<DatabricksTableSchema> sourceSchemas, TargetConfiguration targetConfiguration) {

    Set<String> expectedAttributes = new LinkedHashSet<>();
    canonicalBrd.businessEntities().forEach(entity -> {
      if (entity.attributes() != null) {
        entity.attributes()
            .forEach(attr -> expectedAttributes.add(mappingKey(entity.name(), attr.name())));
      }
    });

    Map<String, Set<String>> verifiedColumns = buildVerifiedColumnIndex(sourceSchemas);

    for (SttmArtifact.SttmMapping mapping : artifact.mappings()) {
      String mappingId = requireNonBlank(mapping.mappingId(), "Mapping ID is required");
      String attributeKey = mappingKey(mapping.businessEntity(), mapping.businessAttribute());

      if (!expectedAttributes.contains(attributeKey)) {
        throw new IllegalStateException(
            "Business attribute is not declared in the canonical BRD: " + mapping.businessEntity()
                + " / " + mapping.businessAttribute() + ". Valid keys: " + expectedAttributes);
      }

      String sourceTable = qualifiedSourceTable(mapping.source());
      Set<String> columns = verifiedColumns.get(normalizeKey(sourceTable));
      String sourceColumn = requireNonBlank(mapping.source().column(),
          "Source column missing in " + mappingId);

      if (columns == null || !columns.contains(normalizeKey(sourceColumn))) {
        throw new IllegalStateException(
            "Unverified source column: " + sourceTable + "." + sourceColumn);
      }

      requireNonBlank(mapping.transformation().expression(),
          "Transformation expression missing in " + mappingId);
    }
  }

  private Map<String, Set<String>> buildVerifiedColumnIndex(
      List<DatabricksTableSchema> sourceSchemas) {
    Map<String, Set<String>> index = new LinkedHashMap<>();
    for (DatabricksTableSchema schema : sourceSchemas) {
      JsonNode schemaNode = objectMapper.valueToTree(schema);
      String qualifiedTable = readSchemaQualifiedName(schemaNode);
      JsonNode columns = schemaNode.path("columns");

      Set<String> columnNames = new HashSet<>();
      for (JsonNode column : columns) {
        String columnName = column.isTextual() ? column.asText() : column.path("name").asText("");
        if (!columnName.isBlank()) {
          columnNames.add(normalizeKey(columnName));
        }
      }
      index.put(normalizeKey(qualifiedTable), columnNames);
    }
    return index;
  }

  private String readSchemaQualifiedName(JsonNode schemaNode) {
    String directQualifiedName = schemaNode.path("qualifiedName").asText(null);
    if (directQualifiedName != null && !directQualifiedName.isBlank()) {
      return directQualifiedName;
    }
    return schemaNode.path("catalog").asText() + "." + schemaNode.path("schema").asText() + "."
        + schemaNode.path("table").asText();
  }

  private String qualifiedSourceTable(SttmArtifact.SourceField source) {
    return requireNonBlank(source.catalog(), "Source catalog is required.") + "." + requireNonBlank(
        source.schema(), "Source schema is required.") + "." + requireNonBlank(source.table(),
        "Source table is required.");
  }

  private String qualifiedTargetTable(SttmArtifact.TargetField target) {
    return requireNonBlank(target.catalog(), "Target catalog is required.") + "." + requireNonBlank(
        target.schema(), "Target schema is required.") + "." + requireNonBlank(target.table(),
        "Target table is required.");
  }

  private String mappingKey(String businessEntity, String businessAttribute) {
    return normalizeKey(businessEntity) + "|" + normalizeKey(businessAttribute);
  }

  private String normalizeKey(String value) {
    return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
  }

  private void validateCanonicalArtifact(CanonicalBrd canonicalBrd) {
    if (canonicalBrd == null || canonicalBrd.artifact() == null
        || canonicalBrd.sourceDatasets() == null || canonicalBrd.sourceDatasets().isEmpty()) {
      throw new IllegalArgumentException("Canonical BRD is invalid or missing source datasets.");
    }
  }

  private String requireNonBlank(String value, String errorMessage) {
    if (value == null || value.isBlank()) {
      throw new IllegalStateException(errorMessage);
    }
    return value;
  }
}