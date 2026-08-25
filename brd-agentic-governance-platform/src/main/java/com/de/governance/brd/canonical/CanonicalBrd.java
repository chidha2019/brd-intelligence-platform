package com.de.governance.brd.canonical;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Versioned, evidence-backed business specification; never asserts unobserved metadata.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record CanonicalBrd(ArtifactMetadata artifact, DocumentMetadata document,
                           ExtractionProvenance extraction,
                           List<SectionInventory> sections,
                           List<BusinessObjective> businessObjectives, Scope scope,
                           List<SourceSystem> sourceSystems, List<SourceDataset> sourceDatasets,
                           List<BusinessEntity> businessEntities,
                           List<BusinessRequirement> businessRequirements,
                           List<BusinessRule> businessRules, List<DataQualityRule> dataQualityRules,
                           List<BusinessTermCandidate> businessTermCandidates,
                           List<GovernanceRequirement> governanceRequirements,
                           List<SecurityRequirement> securityRequirements,
                           List<NonfunctionalRequirement> nonfunctionalRequirements,
                           List<AcceptanceCriterion> acceptanceCriteria,
                           List<OpenDecision> openDecisions,
                           List<ApprovalRequirement> approvalRequirements,
                           ValidationSummary validation) {

  public CanonicalBrd withStatusAndValidation(String status, ValidationSummary summary) {
    ArtifactMetadata updated = new ArtifactMetadata(artifact.documentId(), artifact.workflowId(),
        artifact.artifactType(), artifact.schemaVersion(), artifact.artifactVersion(), status,
        artifact.createdAt());
    return new CanonicalBrd(updated, document, extraction, sections, businessObjectives, scope,
        sourceSystems, sourceDatasets, businessEntities, businessRequirements, businessRules,
        dataQualityRules, businessTermCandidates, governanceRequirements, securityRequirements,
        nonfunctionalRequirements, acceptanceCriteria, openDecisions, approvalRequirements,
        summary);
  }

  public record ArtifactMetadata(UUID documentId, UUID workflowId, String artifactType,
                                 String schemaVersion,
                                 String artifactVersion, String status, Instant createdAt) {

  }

  public record DocumentMetadata(String title, String documentReference, String project,
                                 String businessUnit,
                                 String version, String status, String documentDate,
                                 String businessOwner,
                                 String platformScope, String filename, String mediaType,
                                 String sourceSha256,
                                 List<Evidence> evidence) {

  }

  public record ExtractionProvenance(String strategy, String parser, String parserVersion,
                                     boolean llmUsed,
                                     boolean inventedMetadataAllowed, Instant extractedAt,
                                     List<String> supportedFormats) {

  }

  public record Evidence(String sectionId, String sectionTitle, String locator, String quote,
                         String extractionMethod) {

  }

  public record SectionInventory(String sectionId, String title, String normalizedTitle,
                                 int ordinal, int blockCount,
                                 int tableRowCount) {

  }

  public record BusinessObjective(String objectiveId, String description, Evidence evidence) {

  }

  public record Scope(List<ScopeItem> included, List<ScopeItem> excluded) {

  }

  public record ScopeItem(String description, Evidence evidence) {

  }

  public record SourceSystem(String systemId, String name, String description, Evidence evidence) {

  }

  public record SourceDataset(String datasetId, String catalog, String schema, String table,
                              String qualifiedName,
                              String sourceSystem, String businessMeaning, Evidence evidence) {

  }

  public record BusinessEntity(String entityId, String name, String description,
                               List<BusinessAttribute> attributes,
                               Evidence evidence) {

  }

  public record BusinessAttribute(String attributeId, String name, String entityName,
                                  String dataType,
                                  String criticality, String classification, Evidence evidence) {

  }

  public record BusinessRequirement(String requirementId, String title, String description,
                                    String priority,
                                    Evidence evidence) {

  }

  public record BusinessRule(String ruleId, String title, String description, String relatedEntity,
                             Evidence evidence) {

  }

  public record DataQualityRule(String ruleId, String title, String description,
                                String relatedAttribute,
                                String ruleType, String severity, Evidence evidence) {

  }

  public record BusinessTermCandidate(String candidateId, String name, String conceptType,
                                      String relatedEntity,
                                      String glossaryStatus, Evidence evidence) {

  }

  public record GovernanceRequirement(String requirementId, String description, Evidence evidence) {

  }

  public record SecurityRequirement(String requirementId, String title, String description,
                                    Evidence evidence) {

  }

  public record NonfunctionalRequirement(String requirementId, String title, String description,
                                         Evidence evidence) {

  }

  public record AcceptanceCriterion(String criterionId, String title, String description,
                                    Evidence evidence) {

  }

  public record OpenDecision(String decisionId, String description, Evidence evidence) {

  }

  public record ApprovalRequirement(String role, String accountability, String status,
                                    Evidence evidence) {

  }

  public record ValidationSummary(boolean valid, List<String> errors, List<String> warnings,
                                  int checkedEvidenceCount,
                                  String sourceIntegritySha256) {

  }
}
