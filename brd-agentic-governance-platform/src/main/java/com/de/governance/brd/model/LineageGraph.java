package com.de.governance.brd.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public record LineageGraph(
    String documentId,
    String workflowId,
    String status,
    Instant generatedAt,
    boolean unityCatalogOverlay,
    List<LineageNode> nodes,
    List<LineageEdge> edges,
    LineageSummary summary,
    List<LineageNarrative> narratives,
    List<LineagePath> rankedPaths
) {

  public LineageGraph withAgentInsights(List<LineageNarrative> nextNarratives, List<LineagePath> nextPaths) {
    return new LineageGraph(
        documentId,
        workflowId,
        status,
        generatedAt,
        unityCatalogOverlay,
        nodes,
        edges,
        summary,
        nextNarratives == null ? List.of() : nextNarratives,
        nextPaths == null ? List.of() : nextPaths
    );
  }

  public LineageGraph withOverlay(boolean overlayApplied) {
    return new LineageGraph(
        documentId,
        workflowId,
        status,
        generatedAt,
        overlayApplied,
        nodes,
        edges,
        summary,
        narratives,
        rankedPaths
    );
  }

  public record LineageNode(
      String id,
      String layer,
      String grain,
      String label,
      String qualifiedName,
      String status,
      String owner,
      Map<String, Object> evidence
  ) {
  }

  public record LineageEdge(
      String id,
      String from,
      String to,
      String kind,
      String mappingId,
      Double confidence,
      String grain,
      String source
  ) {
  }

  public record LineageSummary(
      int nodeCount,
      int edgeCount,
      int columnEdges,
      int tableEdges,
      int missingNodes,
      int brokenEdges
  ) {
  }

  public record LineageNarrative(
      String nodeId,
      String title,
      String detail
  ) {
  }

  public record LineagePath(
      List<String> nodeIds,
      double score,
      String label
  ) {
  }

  public static Map<String, Object> evidence(Object... pairs) {
    Map<String, Object> map = new LinkedHashMap<>();
    for (int index = 0; index + 1 < pairs.length; index += 2) {
      if (pairs[index] != null && pairs[index + 1] != null) {
        map.put(String.valueOf(pairs[index]), pairs[index + 1]);
      }
    }
    return map;
  }

  public static LineageSummary summarize(List<LineageNode> nodes, List<LineageEdge> edges) {
    int missing = 0;
    for (LineageNode node : nodes) {
      if ("MISSING".equalsIgnoreCase(node.status()) || "BROKEN".equalsIgnoreCase(node.status())) {
        missing++;
      }
    }
    int columnEdges = 0;
    int tableEdges = 0;
    int broken = 0;
    var ids = nodes.stream().map(LineageNode::id).collect(java.util.stream.Collectors.toSet());
    for (LineageEdge edge : edges) {
      if ("column".equalsIgnoreCase(edge.grain())) {
        columnEdges++;
      } else {
        tableEdges++;
      }
      if (!ids.contains(edge.from()) || !ids.contains(edge.to())) {
        broken++;
      }
    }
    return new LineageSummary(nodes.size(), edges.size(), columnEdges, tableEdges, missing, broken);
  }

  public static List<LineageNarrative> emptyNarratives() {
    return new ArrayList<>();
  }

  public static List<LineagePath> emptyPaths() {
    return new ArrayList<>();
  }
}
