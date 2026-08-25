package com.de.governance.brd.lineage;

import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.canonical.CanonicalBrd.BusinessAttribute;
import com.de.governance.brd.canonical.CanonicalBrd.BusinessEntity;
import com.de.governance.brd.canonical.CanonicalBrd.BusinessRequirement;
import com.de.governance.brd.canonical.CanonicalBrd.BusinessTermCandidate;
import com.de.governance.brd.canonical.CanonicalBrd.DataQualityRule;
import com.de.governance.brd.canonical.CanonicalBrd.SourceDataset;
import com.de.governance.brd.model.LineageGraph;
import com.de.governance.brd.model.LineageGraph.LineageEdge;
import com.de.governance.brd.model.LineageGraph.LineageNode;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

@Component
public class LineageGraphAssembler {

  public LineageGraph assemble(
      CanonicalBrd canonical,
      JsonNode validationJson,
      JsonNode sttmJson,
      String pipelineTarget
  ) {
    Map<String, LineageNode> nodes = new LinkedHashMap<>();
    List<LineageEdge> edges = new ArrayList<>();
    Set<String> edgeKeys = new LinkedHashSet<>();
    Map<String, String> findingStatus = indexFindings(validationJson);

    String documentId = canonical.artifact() != null && canonical.artifact().documentId() != null
        ? canonical.artifact().documentId().toString()
        : "";
    String workflowId = canonical.artifact() != null && canonical.artifact().workflowId() != null
        ? canonical.artifact().workflowId().toString()
        : "";

    List<BusinessRequirement> requirements = safeList(canonical.businessRequirements());
    List<BusinessEntity> entities = safeList(canonical.businessEntities());
    List<BusinessTermCandidate> terms = safeList(canonical.businessTermCandidates());
    List<SourceDataset> datasets = safeList(canonical.sourceDatasets());
    List<DataQualityRule> dqRules = safeList(canonical.dataQualityRules());

    for (BusinessRequirement requirement : requirements) {
      String id = "business-req-" + slug(requirement.requirementId(), requirement.title());
      put(nodes, new LineageNode(
          id,
          "business",
          "concept",
          text(requirement.title(), requirement.requirementId()),
          requirement.requirementId(),
          "READY",
          ownerOf(canonical),
          LineageGraph.evidence("kind", "requirement", "requirementId", requirement.requirementId())
      ));
    }

    for (BusinessEntity entity : entities) {
      String entityId = "business-ent-" + slug(entity.entityId(), entity.name());
      put(nodes, new LineageNode(
          entityId,
          "business",
          "concept",
          text(entity.name(), entity.entityId()),
          entity.name(),
          statusFor(findingStatus, entity.name(), "READY"),
          ownerOf(canonical),
          LineageGraph.evidence("kind", "entity", "entityId", entity.entityId())
      ));
      linkRequirement(nodes, edges, edgeKeys, entityId, requirements);

      for (BusinessAttribute attribute : safeList(entity.attributes())) {
        String attrId = "business-attr-" + slug(attribute.attributeId(), attribute.name());
        put(nodes, new LineageNode(
            attrId,
            "business",
            "column",
            text(attribute.name(), attribute.attributeId()),
            join(entity.name(), attribute.name()),
            statusFor(findingStatus, attribute.name(), "READY"),
            ownerOf(canonical),
            LineageGraph.evidence(
                "kind", "attribute",
                "entity", entity.name(),
                "dataType", attribute.dataType(),
                "classification", attribute.classification()
            )
        ));
        connect(edges, edgeKeys, entityId, attrId, "requires", null, 1.0, "column", "canonical");
      }
    }

    for (BusinessTermCandidate term : terms) {
      String glossaryId = "glossary-" + slug(term.candidateId(), term.name());
      put(nodes, new LineageNode(
          glossaryId,
          "glossary",
          "concept",
          text(term.name(), term.candidateId()),
          term.name(),
          statusFor(findingStatus, term.name(), text(term.glossaryStatus(), "PENDING")),
          ownerOf(canonical),
          LineageGraph.evidence(
              "kind", "glossary",
              "conceptType", term.conceptType(),
              "relatedEntity", term.relatedEntity(),
              "collibraStatus", statusFor(findingStatus, term.name(), term.glossaryStatus())
          )
      ));
      String related = firstNodeByLabel(nodes, term.relatedEntity());
      if (related != null) {
        connect(edges, edgeKeys, related, glossaryId, "representedBy", null, 1.0, "concept", "canonical");
      }
    }

    for (SourceDataset dataset : datasets) {
      String qualified = text(dataset.qualifiedName(), dataset.table());
      String tableId = "physical-table-" + slug(qualified, dataset.table());
      put(nodes, new LineageNode(
          tableId,
          "physical",
          "table",
          text(dataset.table(), qualified),
          qualified,
          statusFor(findingStatus, qualified, statusFor(findingStatus, dataset.table(), "REVIEW")),
          "Data Engineering",
          LineageGraph.evidence(
              "kind", "physical-table",
              "catalog", dataset.catalog(),
              "schema", dataset.schema(),
              "sourceSystem", dataset.sourceSystem(),
              "businessMeaning", dataset.businessMeaning()
          )
      ));
      String meaning = firstNodeByLabel(nodes, dataset.businessMeaning());
      if (meaning != null) {
        connect(edges, edgeKeys, meaning, tableId, "representedBy", null, 0.85, "table", "canonical");
      }
    }

    JsonNode mappings = sttmJson == null ? null : sttmJson.path("mappings");
    if (mappings != null && mappings.isArray()) {
      int index = 0;
      for (JsonNode mapping : mappings) {
        index++;
        assembleMapping(nodes, edges, edgeKeys, mapping, index, findingStatus, dqRules);
      }
    }

    String goldTable = firstNonBlank(
        pipelineTarget,
        text(sttmJson == null ? "" : sttmJson.path("pipelineExecution").path("targetTable").asText(""), "")
    );
    if (!goldTable.isBlank()) {
      String productId = "product-table-" + slug(goldTable, goldTable);
      put(nodes, new LineageNode(
          productId,
          "product",
          "table",
          lastSegment(goldTable),
          goldTable,
          "READY",
          "Data Engineering",
          LineageGraph.evidence("kind", "gold-product", "pipelineTarget", goldTable)
      ));
      for (LineageNode node : List.copyOf(nodes.values())) {
        if ("product".equals(node.layer()) && "column".equals(node.grain())) {
          connect(edges, edgeKeys, node.id(), productId, "publishes", null, 1.0, "table", "sttm");
        }
      }
    }

    List<LineageNode> nodeList = new ArrayList<>(nodes.values());
    return new LineageGraph(
        documentId,
        workflowId,
        "ASSEMBLED",
        Instant.now(),
        false,
        nodeList,
        edges,
        LineageGraph.summarize(nodeList, edges),
        LineageGraph.emptyNarratives(),
        LineageGraph.emptyPaths()
    );
  }

  private void assembleMapping(
      Map<String, LineageNode> nodes,
      List<LineageEdge> edges,
      Set<String> edgeKeys,
      JsonNode mapping,
      int index,
      Map<String, String> findingStatus,
      List<DataQualityRule> dqRules
  ) {
    String mappingId = text(mapping.path("mappingId").asText(""), "MAP-" + index);
    JsonNode source = mapping.path("source");
    JsonNode target = mapping.path("target");
    JsonNode transformation = mapping.path("transformation");
    String sourceQualified = qualified(source);
    String targetQualified = qualified(target);
    String expression = firstNonBlank(
        transformation.path("expression").asText(""),
        transformation.path("type").asText(""),
        "DIRECT"
    );
    String mappingStatus = mapping.path("status").asText("Review");
    String nodeStatus = mappingStatus.toUpperCase(Locale.ROOT).contains("RESOLVED")
        || mappingStatus.equalsIgnoreCase("MAPPED") ? "VALIDATED" : "REVIEW";

    String sourceTable = tableOf(source, sourceQualified);
    String targetTable = tableOf(target, targetQualified);
    String sourceCol = source.path("column").asText("");
    String targetCol = target.path("column").asText("");

    String physicalTableId = ensureTable(nodes, "physical", sourceTable, sourceQualified, findingStatus);
    String productTableId = ensureTable(nodes, "product", targetTable, targetQualified, findingStatus);

    String physicalColId = null;
    if (!sourceCol.isBlank()) {
      physicalColId = "physical-col-" + slug(sourceQualified, sourceCol);
      put(nodes, new LineageNode(
          physicalColId,
          "physical",
          "column",
          sourceCol,
          sourceQualified,
          nodeStatus,
          "Data Engineering",
          LineageGraph.evidence("kind", "source-column", "table", sourceTable, "dataType", source.path("dataType").asText(""))
      ));
      connect(edges, edgeKeys, physicalTableId, physicalColId, "requires", mappingId, 1.0, "column", "sttm");
    }

    String transformId = "transform-" + slug(mappingId, expression);
    put(nodes, new LineageNode(
        transformId,
        "transform",
        "column",
        expression,
        mappingId,
        nodeStatus,
        "Mapping Agent",
        LineageGraph.evidence(
            "kind", "transform",
            "mappingId", mappingId,
            "type", transformation.path("type").asText("DIRECT"),
            "expression", expression,
            "businessAttribute", mapping.path("businessAttribute").asText(""),
            "businessEntity", mapping.path("businessEntity").asText("")
        )
    ));

    String productColId = null;
    if (!targetCol.isBlank()) {
      productColId = "product-col-" + slug(targetQualified, targetCol);
      put(nodes, new LineageNode(
          productColId,
          "product",
          "column",
          targetCol,
          targetQualified,
          nodeStatus,
          "Data Engineering",
          LineageGraph.evidence("kind", "target-column", "table", targetTable, "dataType", target.path("dataType").asText(""))
      ));
      connect(edges, edgeKeys, productColId, productTableId, "publishes", mappingId, 1.0, "table", "sttm");
    }

    if (physicalColId != null) {
      connect(edges, edgeKeys, physicalColId, transformId, "mapsTo", mappingId, confidence(mapping), "column", "sttm");
    } else {
      connect(edges, edgeKeys, physicalTableId, transformId, "mapsTo", mappingId, confidence(mapping), "table", "sttm");
    }
    if (productColId != null) {
      connect(edges, edgeKeys, transformId, productColId, "transforms", mappingId, confidence(mapping), "column", "sttm");
    } else {
      connect(edges, edgeKeys, transformId, productTableId, "transforms", mappingId, confidence(mapping), "table", "sttm");
    }
    connect(edges, edgeKeys, physicalTableId, productTableId, "mapsTo", mappingId, confidence(mapping), "table", "sttm");

    String attributeName = mapping.path("businessAttribute").asText("");
    String entityName = mapping.path("businessEntity").asText("");
    String businessNode = firstNodeByLabel(nodes, attributeName);
    if (businessNode == null) {
      businessNode = firstNodeByLabel(nodes, entityName);
    }
    if (businessNode != null) {
      connect(edges, edgeKeys, businessNode, physicalColId == null ? physicalTableId : physicalColId,
          "representedBy", mappingId, confidence(mapping), "column", "sttm");
    }

    JsonNode controls = mapping.path("dataQualityControls");
    if (controls.isArray()) {
      for (JsonNode control : controls) {
        String ruleId = firstNonBlank(control.path("ruleId").asText(""), control.path("ruleName").asText(""), "DQ-" + index);
        String qualityId = "quality-" + slug(ruleId, control.path("ruleName").asText(""));
        put(nodes, new LineageNode(
            qualityId,
            "quality",
            "column",
            text(control.path("ruleName").asText(""), ruleId),
            ruleId,
            statusFor(findingStatus, control.path("ruleName").asText(""), nodeStatus),
            "Data Quality Office",
            LineageGraph.evidence(
                "kind", "quality-control",
                "severity", control.path("severity").asText(""),
                "expression", control.path("expression").asText(""),
                "mappingId", mappingId
            )
        ));
        String checked = productColId == null ? productTableId : productColId;
        connect(edges, edgeKeys, qualityId, checked, "checks", mappingId, 1.0, "column", "sttm");
      }
    }

    for (DataQualityRule rule : dqRules) {
      if (attributeName.isBlank() || rule.relatedAttribute() == null) {
        continue;
      }
      if (!attributeName.equalsIgnoreCase(rule.relatedAttribute()) && !attributeName.equalsIgnoreCase(rule.title())) {
        continue;
      }
      String qualityId = "quality-" + slug(rule.ruleId(), rule.title());
      put(nodes, new LineageNode(
          qualityId,
          "quality",
          "column",
          text(rule.title(), rule.ruleId()),
          rule.ruleId(),
          statusFor(findingStatus, rule.title(), "READY"),
          "Data Quality Office",
          LineageGraph.evidence("kind", "canonical-quality", "severity", rule.severity(), "ruleType", rule.ruleType())
      ));
      String checked = productColId == null ? productTableId : productColId;
      connect(edges, edgeKeys, qualityId, checked, "checks", mappingId, 1.0, "column", "canonical");
    }
  }

  private String ensureTable(
      Map<String, LineageNode> nodes,
      String layer,
      String table,
      String qualified,
      Map<String, String> findingStatus
  ) {
    String id = layer + "-table-" + slug(table, table);
    put(nodes, new LineageNode(
        id,
        layer,
        "table",
        lastSegment(text(table, qualified)),
        text(table, qualified),
        statusFor(findingStatus, qualified, "READY"),
        "Data Engineering",
        LineageGraph.evidence("kind", layer + "-table")
    ));
    return id;
  }

  private void linkRequirement(
      Map<String, LineageNode> nodes,
      List<LineageEdge> edges,
      Set<String> edgeKeys,
      String entityId,
      List<BusinessRequirement> requirements
  ) {
    if (requirements.isEmpty()) {
      return;
    }
    String reqId = "business-req-" + slug(requirements.get(0).requirementId(), requirements.get(0).title());
    if (nodes.containsKey(reqId)) {
      connect(edges, edgeKeys, reqId, entityId, "requires", null, 1.0, "concept", "canonical");
    }
  }

  private Map<String, String> indexFindings(JsonNode validationJson) {
    Map<String, String> index = new LinkedHashMap<>();
    if (validationJson == null || validationJson.isNull()) {
      return index;
    }
    collectFindings(index, validationJson.path("findings"));
    collectFindings(index, validationJson.path("collibra").path("findings"));
    collectFindings(index, validationJson.path("databricks").path("findings"));
    for (String bucket : List.of("validated", "missing", "reviewRequired")) {
      collectFindings(index, validationJson.path("collibra").path(bucket));
      collectFindings(index, validationJson.path("databricks").path(bucket));
    }
    return index;
  }

  private void collectFindings(Map<String, String> index, JsonNode array) {
    if (array == null || !array.isArray()) {
      return;
    }
    for (JsonNode finding : array) {
      String name = firstNonBlank(
          finding.path("requestedName").asText(""),
          finding.path("asset").asText(""),
          finding.path("matchedAssetName").asText(""),
          finding.path("name").asText("")
      );
      String status = firstNonBlank(finding.path("status").asText(""), "REVIEW");
      if (!name.isBlank()) {
        index.put(name.toLowerCase(Locale.ROOT), status.toUpperCase(Locale.ROOT));
      }
    }
  }

  private String statusFor(Map<String, String> findings, String name, String fallback) {
    if (name == null || name.isBlank()) {
      return text(fallback, "READY");
    }
    String hit = findings.get(name.toLowerCase(Locale.ROOT));
    return hit == null ? text(fallback, "READY") : hit;
  }

  private void put(Map<String, LineageNode> nodes, LineageNode node) {
    nodes.putIfAbsent(node.id(), node);
  }

  private void connect(
      List<LineageEdge> edges,
      Set<String> edgeKeys,
      String from,
      String to,
      String kind,
      String mappingId,
      double confidence,
      String grain,
      String source
  ) {
    if (from == null || to == null || from.isBlank() || to.isBlank() || from.equals(to)) {
      return;
    }
    String key = from + "->" + to + ":" + kind + ":" + grain;
    if (!edgeKeys.add(key)) {
      return;
    }
    edges.add(new LineageEdge(key, from, to, kind, mappingId, confidence, grain, source));
  }

  private String firstNodeByLabel(Map<String, LineageNode> nodes, String label) {
    if (label == null || label.isBlank()) {
      return null;
    }
    String needle = label.trim().toLowerCase(Locale.ROOT);
    for (LineageNode node : nodes.values()) {
      if (needle.equalsIgnoreCase(node.label()) || needle.equalsIgnoreCase(node.qualifiedName())) {
        return node.id();
      }
    }
    return null;
  }

  private String qualified(JsonNode field) {
    return firstNonBlank(
        field.path("qualifiedName").asText(""),
        join(field.path("catalog").asText(""), field.path("schema").asText(""), field.path("table").asText(""), field.path("column").asText(""))
    );
  }

  private String tableOf(JsonNode field, String qualified) {
    String table = join(field.path("catalog").asText(""), field.path("schema").asText(""), field.path("table").asText(""));
    if (!table.isBlank()) {
      return table;
    }
    String[] parts = qualified.split("\\.");
    if (parts.length >= 3) {
      return parts[0] + "." + parts[1] + "." + parts[2];
    }
    return qualified;
  }

  private double confidence(JsonNode mapping) {
    JsonNode evidence = mapping.path("governanceEvidence");
    if (evidence.has("confidence") && evidence.path("confidence").isNumber()) {
      return evidence.path("confidence").asDouble();
    }
    return 1.0;
  }

  private String ownerOf(CanonicalBrd canonical) {
    if (canonical.document() == null || canonical.document().businessOwner() == null) {
      return "Governance Admin";
    }
    return canonical.document().businessOwner();
  }

  private String slug(String primary, String fallback) {
    String raw = text(primary, fallback).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-");
    return raw.replaceAll("(^-|-$)", "");
  }

  private String lastSegment(String value) {
    if (value == null || value.isBlank()) {
      return value;
    }
    String[] parts = value.split("\\.");
    return parts[parts.length - 1];
  }

  private String join(String... parts) {
    List<String> values = new ArrayList<>();
    for (String part : parts) {
      if (part != null && !part.isBlank()) {
        values.add(part);
      }
    }
    return String.join(".", values);
  }

  private String text(String value, String fallback) {
    return value == null || value.isBlank() ? (fallback == null ? "" : fallback) : value;
  }

  private String firstNonBlank(String... values) {
    for (String value : values) {
      if (value != null && !value.isBlank()) {
        return value;
      }
    }
    return "";
  }

  private <T> List<T> safeList(List<T> values) {
    return values == null ? List.of() : values;
  }
}
