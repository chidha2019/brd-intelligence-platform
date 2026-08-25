package com.de.governance.brd.model;


public record TargetConfiguration(

    String catalog,

    String schema,

    String table,

    String qualifiedName

) {

  public TargetConfiguration {

    if (catalog == null || catalog.isBlank()) {

      throw new IllegalArgumentException("Target catalog is required.");
    }

    if (schema == null || schema.isBlank()) {

      throw new IllegalArgumentException("Target schema is required.");
    }

    if (table == null || table.isBlank()) {

      throw new IllegalArgumentException("Target table is required.");
    }

    if (qualifiedName == null || qualifiedName.isBlank()) {

      qualifiedName = catalog

          + "."

          + schema

          + "."

          + table;
    }
  }
}