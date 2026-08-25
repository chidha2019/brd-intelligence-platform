package com.de.governance.brd.model;

import java.util.List;

public record DatabricksTableSchema(

    String qualifiedTableName,

    String catalog,

    String schema,

    String table,

    String tableType,

    String description,

    List<ColumnMetadata> columns,

    List<String> primaryKeyColumns,

    List<ForeignKeyMetadata> foreignKeys

) {

  public DatabricksTableSchema {

    columns = columns == null ? List.of() : List.copyOf(columns);

    primaryKeyColumns = primaryKeyColumns == null ? List.of() : List.copyOf(primaryKeyColumns);

    foreignKeys = foreignKeys == null ? List.of() : List.copyOf(foreignKeys);
  }

  public record ColumnMetadata(

      String name,

      String dataType,

      boolean nullable,

      String description,

      int position

  ) {

  }

  public record ForeignKeyMetadata(

      String name,

      List<String> sourceColumns,

      String referencedTable,

      List<String> referencedColumns

  ) {

    public ForeignKeyMetadata {

      sourceColumns = sourceColumns == null ? List.of() : List.copyOf(sourceColumns);

      referencedColumns = referencedColumns == null ? List.of() : List.copyOf(referencedColumns);
    }
  }
}