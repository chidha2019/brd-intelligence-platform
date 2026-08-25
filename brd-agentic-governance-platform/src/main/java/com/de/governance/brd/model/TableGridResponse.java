package com.de.governance.brd.model;

import java.util.List;
import java.util.Map;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TableGridResponse {

  private String qualifiedTable;
  private int totalRows;
  private List<GridColumn> columns;
  private List<Map<String, Object>> rows;

  @Data
  @AllArgsConstructor
  @NoArgsConstructor
  public static class GridColumn {

    private String field;       // column accessor key
    private String headerName;  // display title
    private String type;        // STRING, INT, TIMESTAMP, etc.
  }
}