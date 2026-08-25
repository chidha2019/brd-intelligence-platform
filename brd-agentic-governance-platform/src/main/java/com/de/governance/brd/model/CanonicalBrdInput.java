package com.de.governance.brd.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import java.util.UUID;

/**
 * Compatible with the existing deterministic canonical BRD agent; unknown fields remain intact
 * upstream.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanonicalBrdInput(Artifact artifact, Validation validation,
                                List<BusinessEntity> businessEntities,
                                List<SourceSystem> sourceSystems,
                                List<BusinessRule> businessRules,
                                List<DataQualityRule> dataQualityRules,
                                List<BusinessTermCandidate> businessTermCandidates) {

  public CanonicalBrdInput {
    businessEntities = safe(businessEntities);
    sourceSystems = safe(sourceSystems);
    businessRules = safe(businessRules);
    dataQualityRules = safe(dataQualityRules);
    businessTermCandidates = safe(businessTermCandidates);
  }

  private static <T> List<T> safe(List<T> values) {
    return values == null ? List.of() : List.copyOf(values);
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Artifact(UUID documentId, UUID workflowId, String artifactType,
                         String artifactVersion, String status) {

  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Validation(boolean valid) {

  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Evidence(String sectionId, String sectionTitle, String locator, String quote) {

  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record BusinessEntity(String entityId, String name, String description,
                               List<BusinessAttribute> attributes, Evidence evidence) {

    public BusinessEntity {
      attributes = safe(attributes);
    }
  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record BusinessAttribute(String attributeId, String name, String entityName,
                                  Evidence evidence) {

  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record SourceSystem(String systemId, String name, String description, Evidence evidence) {

  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record BusinessRule(String ruleId, String title, String description, Evidence evidence) {

  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record DataQualityRule(String ruleId, String title, String description,
                                Evidence evidence) {

  }

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record BusinessTermCandidate(String candidateId, String name, String conceptType,
                                      String relatedEntity, Evidence evidence) {

  }
}
