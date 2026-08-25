package com.de.governance.brd.lineage;

import com.de.governance.brd.databricks.DatabricksSqlStatementService;
import com.de.governance.brd.model.LineageGraph;
import com.de.governance.brd.model.LineageGraph.LineageEdge;
import com.de.governance.brd.model.LineageGraph.LineageNode;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class UnityCatalogLineageOverlay {

  private final DatabricksSqlStatementService sqlStatementService;

  public OverlayResult apply(List<LineageNode> nodes, List<LineageEdge> edges) {
    Set<String> tables = new LinkedHashSet<>();
    for (LineageNode node : nodes) {
      if (("physical".equals(node.layer()) || "product".equals(node.layer()))
          && node.qualifiedName() != null && !node.qualifiedName().isBlank()) {
        tables.add(tableKey(node.qualifiedName()));
      }
    }
    if (tables.isEmpty()) {
      return new OverlayResult(false, edges);
    }

    try {
      List<Map<String, Object>> tableRows = sqlStatementService.executeQuery(tableLineageSql(tables));
      List<Map<String, Object>> columnRows = sqlStatementService.executeQuery(columnLineageSql(tables));
      List<LineageEdge> next = new ArrayList<>(edges);
      int added = 0;
      added += mergeObserved(nodes, next, tableRows, "table");
      added += mergeObserved(nodes, next, columnRows, "column");
      log.info("UNITY_CATALOG_LINEAGE_OVERLAY applied={} addedEdges={}", added > 0, added);
      return new OverlayResult(true, next);
    } catch (Exception exception) {
      log.warn("UNITY_CATALOG_LINEAGE_OVERLAY skipped: {}", exception.getMessage());
      return new OverlayResult(false, edges);
    }
  }

  private int mergeObserved(
      List<LineageNode> nodes,
      List<LineageEdge> edges,
      List<Map<String, Object>> rows,
      String grain
  ) {
    int added = 0;
    Set<String> existing = new LinkedHashSet<>();
    for (LineageEdge edge : edges) {
      existing.add(edge.from() + "->" + edge.to() + ":" + edge.kind());
    }
    for (Map<String, Object> row : rows) {
      String sourceName = stringVal(row, grain.equals("column") ? "source_column" : "source_table_full_name");
      String targetName = stringVal(row, grain.equals("column") ? "target_column" : "target_table_full_name");
      if (sourceName.isBlank() || targetName.isBlank()) {
        continue;
      }
      String fromId = findNode(nodes, sourceName, grain);
      String toId = findNode(nodes, targetName, grain);
      if (fromId == null || toId == null) {
        continue;
      }
      String key = fromId + "->" + toId + ":observed";
      if (existing.contains(key) || fromId.equals(toId)) {
        continue;
      }
      existing.add(key);
      edges.add(new LineageEdge(
          "uc-" + grain + "-" + added,
          fromId,
          toId,
          "observed",
          null,
          1.0,
          grain,
          "unity-catalog"
      ));
      added++;
    }
    return added;
  }

  private String findNode(List<LineageNode> nodes, String qualified, String grain) {
    String needle = tableKey(qualified);
    for (LineageNode node : nodes) {
      if (!grain.equalsIgnoreCase(node.grain()) && !"table".equals(grain)) {
        continue;
      }
      if (tableKey(node.qualifiedName()).equals(needle) || tableKey(node.label()).equals(needle)) {
        return node.id();
      }
    }
    return null;
  }

  private String tableLineageSql(Set<String> tables) {
    String inList = quoted(tables);
    return """
        SELECT source_table_full_name, target_table_full_name
        FROM system.access.table_lineage
        WHERE event_time > current_timestamp() - INTERVAL 30 DAYS
          AND (lower(source_table_full_name) IN (%s) OR lower(target_table_full_name) IN (%s))
        LIMIT 200
        """.formatted(inList, inList);
  }

  private String columnLineageSql(Set<String> tables) {
    String inList = quoted(tables);
    return """
        SELECT
          concat_ws('.', source_table_full_name, source_column_name) AS source_column,
          concat_ws('.', target_table_full_name, target_column_name) AS target_column
        FROM system.access.column_lineage
        WHERE event_time > current_timestamp() - INTERVAL 30 DAYS
          AND (lower(source_table_full_name) IN (%s) OR lower(target_table_full_name) IN (%s))
        LIMIT 200
        """.formatted(inList, inList);
  }

  private String quoted(Set<String> tables) {
    List<String> values = new ArrayList<>();
    for (String table : tables) {
      values.add("'" + table.replace("'", "''") + "'");
    }
    return String.join(",", values);
  }

  private String tableKey(String value) {
    return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
  }

  private String stringVal(Map<String, Object> row, String key) {
    Object value = row.get(key);
    return value == null ? "" : String.valueOf(value).trim();
  }

  public record OverlayResult(boolean applied, List<LineageEdge> edges) {
  }
}
