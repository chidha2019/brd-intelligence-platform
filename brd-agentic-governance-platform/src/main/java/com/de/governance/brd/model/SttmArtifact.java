package com.de.governance.brd.model;


import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record SttmArtifact(

    UUID documentId,

    UUID workflowId,

    String artifactType,

    String artifactVersion,

    String sourceCanonicalVersion,

    String status,

    Instant generatedAt,

    List<SttmMapping> mappings,

    List<SttmIssue> unresolvedItems,

    SttmSummary summary

) {

  public record SttmMapping(

      String mappingId,

      String businessEntity,

      String businessAttribute,

      SourceField source,

      TargetField target,

      Transformation transformation,

      List<DataQualityControl> dataQualityControls,

      GovernanceEvidence governanceEvidence,

      String status,

      String explanation

  ) {

  }

  public record SourceField(

      String catalog,

      String schema,

      String table,

      String column,

      String dataType,

      String qualifiedName

  ) {

  }

  public record TargetField(

      String catalog,

      String schema,

      String table,

      String column,

      String dataType,

      String qualifiedName,

      String targetStatus

  ) {

  }

  public record Transformation(String type, String expression) {

    public Transformation withExpression(String newExpression) {
      return new Transformation(this.type(), newExpression);
    }
  }

  public record DataQualityControl(

      String ruleId,

      String ruleName,

      String severity,

      String expression

  ) {

  }

  public record GovernanceEvidence(

      String collibraAssetId,

      String collibraAssetName,

      String collibraStatus,

      double confidence

  ) {

  }

  public record SttmIssue(

      String issueId,

      String businessEntity,

      String businessAttribute,

      String reason,

      String severity,

      String requiredAction

  ) {

  }

  public record SttmSummary(

      int totalMappings,

      int resolvedMappings,

      int unresolvedMappings,

      int sourceTables,

      int targetTables

  ) {

  }
}