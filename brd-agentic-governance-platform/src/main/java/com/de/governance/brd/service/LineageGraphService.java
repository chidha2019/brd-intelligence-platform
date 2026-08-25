package com.de.governance.brd.service;

import com.de.governance.brd.agent.DataLineageAgent;
import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.entities.BrdWorkflowEntity;
import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.lineage.LineageGraphAssembler;
import com.de.governance.brd.lineage.UnityCatalogLineageOverlay;
import com.de.governance.brd.model.LineageGraph;
import com.de.governance.brd.model.LineageGraph.LineageNarrative;
import com.de.governance.brd.model.LineageGraph.LineagePath;
import com.de.governance.brd.repositories.BrdWorkflowRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class LineageGraphService {

  private final BrdWorkflowRepository brdWorkflowRepository;
  private final LineageGraphAssembler assembler;
  private final UnityCatalogLineageOverlay unityCatalogLineageOverlay;
  private final DataLineageAgent dataLineageAgent;
  private final ObjectMapper objectMapper;

  @Transactional
  public LineageGraph generate(UUID documentId) {
    BrdWorkflowEntity workflow = load(documentId);
    CanonicalBrd canonical = toCanonical(workflow.getCanonicalJson());
    String pipelineTarget = workflow.getSttmJson() == null
        ? ""
        : workflow.getSttmJson().path("pipelineExecution").path("targetTable").asText("");

    LineageGraph graph = assembler.assemble(
        canonical,
        workflow.getValidationJson(),
        workflow.getSttmJson(),
        pipelineTarget
    );

    UnityCatalogLineageOverlay.OverlayResult overlay = unityCatalogLineageOverlay.apply(graph.nodes(), graph.edges());
    graph = new LineageGraph(
        workflow.getDocumentId().toString(),
        workflow.getWorkflowId().toString(),
        graph.status(),
        graph.generatedAt(),
        overlay.applied(),
        graph.nodes(),
        overlay.edges(),
        LineageGraph.summarize(graph.nodes(), overlay.edges()),
        graph.narratives(),
        graph.rankedPaths()
    );

    graph = enrichWithAgent(graph);

    try {
      workflow.setLineageJson(objectMapper.valueToTree(graph));
      brdWorkflowRepository.saveAndFlush(workflow);
    } catch (Exception exception) {
      throw new BrdException("LINEAGE_PERSISTENCE_FAILED", HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to persist lineage graph", exception);
    }

    log.info("LINEAGE_GRAPH_GENERATED documentId={} nodes={} edges={} overlay={}",
        documentId, graph.summary().nodeCount(), graph.summary().edgeCount(), graph.unityCatalogOverlay());
    return graph;
  }

  public LineageGraph get(UUID documentId) {
    BrdWorkflowEntity workflow = load(documentId);
    if (workflow.getLineageJson() == null || workflow.getLineageJson().isNull()) {
      throw new BrdException("LINEAGE_NOT_FOUND", HttpStatus.NOT_FOUND,
          "No lineage graph has been generated for this document");
    }
    try {
      return objectMapper.treeToValue(workflow.getLineageJson(), LineageGraph.class);
    } catch (Exception exception) {
      throw new BrdException("LINEAGE_JSON_INVALID", HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to read stored lineage graph", exception);
    }
  }

  private LineageGraph enrichWithAgent(LineageGraph graph) {
    try {
      String payload = objectMapper.writeValueAsString(graph);
      String response = dataLineageAgent.explainLineage(payload);
      JsonNode json = objectMapper.readTree(stripFences(response));
      List<LineageNarrative> narratives = new ArrayList<>();
      for (JsonNode item : json.path("narratives")) {
        narratives.add(new LineageNarrative(
            item.path("nodeId").asText(""),
            item.path("title").asText(""),
            item.path("detail").asText("")
        ));
      }
      List<LineagePath> paths = new ArrayList<>();
      for (JsonNode item : json.path("rankedPaths")) {
        List<String> ids = new ArrayList<>();
        item.path("nodeIds").forEach(node -> ids.add(node.asText()));
        paths.add(new LineagePath(ids, item.path("score").asDouble(0), item.path("label").asText("")));
      }
      return graph.withAgentInsights(narratives, paths);
    } catch (Exception exception) {
      log.warn("LINEAGE_AGENT_EXPLANATION skipped: {}", exception.getMessage());
      return graph;
    }
  }

  private String stripFences(String value) {
    if (value == null) {
      return "{}";
    }
    return value.replace("```json", "").replace("```", "").trim();
  }

  private BrdWorkflowEntity load(UUID documentId) {
    return brdWorkflowRepository.findByDocumentId(documentId).orElseThrow(
        () -> new BrdException("WORKFLOW_NOT_FOUND", HttpStatus.NOT_FOUND,
            "No workflow exists for documentId: " + documentId));
  }

  private CanonicalBrd toCanonical(JsonNode canonicalJson) {
    if (canonicalJson == null || canonicalJson.isNull()) {
      throw new BrdException("CANONICAL_JSON_MISSING", HttpStatus.CONFLICT,
          "The workflow does not contain canonical JSON");
    }
    try {
      return objectMapper.treeToValue(canonicalJson, CanonicalBrd.class);
    } catch (Exception exception) {
      throw new BrdException("CANONICAL_JSON_INVALID", HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to deserialize stored canonical JSON", exception);
    }
  }
}
