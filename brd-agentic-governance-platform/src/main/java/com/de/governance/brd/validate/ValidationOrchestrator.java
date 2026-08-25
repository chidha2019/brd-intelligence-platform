package com.de.governance.brd.validate;

import com.de.governance.brd.agent.GovernanceValidationAgent;
import com.de.governance.brd.canonical.CanonicalBrd;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Objects;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import org.springframework.stereotype.Service;

@Service
public class ValidationOrchestrator {

  private static final Logger log = LoggerFactory.getLogger(ValidationOrchestrator.class);

  private final GovernanceValidationAgent validationAgent;

  private final ObjectMapper objectMapper;

  public ValidationOrchestrator(GovernanceValidationAgent validationAgent,
      ObjectMapper objectMapper) {

    this.validationAgent = validationAgent;

    this.objectMapper = objectMapper;
  }

  public String runValidation(CanonicalBrd canonicalBrd) {

    validateCanonicalBrd(canonicalBrd);

    String workflowId = canonicalBrd.artifact().workflowId().toString();

    /*
     * Business concepts belong in Collibra validation.
     */
    List<BusinessTermItem> businessTerms = safeList(canonicalBrd.businessTermCandidates()).stream()
        .map(term -> new BusinessTermItem(term.candidateId(), term.name(), term.conceptType(),
            term.relatedEntity())).toList();

    /*
     * Source systems may be validated against registered
     * Collibra System or Application assets.
     */
    List<SourceSystemItem> sourceSystems = safeList(canonicalBrd.sourceSystems()).stream()
        .map(system -> new SourceSystemItem(system.systemId(), system.name(), system.description()))
        .toList();

    /*
     * Physical datasets belong in Databricks Unity Catalog
     * validation, not Collibra glossary validation.
     */
    List<PhysicalDatasetItem> physicalDatasets = safeList(canonicalBrd.sourceDatasets()).stream()
        .map(dataset -> new PhysicalDatasetItem(dataset.datasetId(), dataset.catalog(),
            dataset.schema(), dataset.table(), dataset.qualifiedName(), dataset.sourceSystem(),
            dataset.businessMeaning())).toList();

    /*
     * Business rules and DQ rules are deliberately excluded
     * from Collibra validation.
     *
     * Examples:
     *
     * - Traceable mapping.
     * - Semantic completeness.
     * - Customer identifier completeness.
     *
     * These remain available in canonicalBrd and will be
     * passed to the STTM generation agent later.
     */
    CollibraValidationScope collibraScope = new CollibraValidationScope(businessTerms,
        sourceSystems, List.of(), List.of());

    DatabricksValidationScope databricksScope = new DatabricksValidationScope(physicalDatasets);

    ValidationRequest request = new ValidationRequest(workflowId, collibraScope, databricksScope);

    log.info("""
            Starting governance validation:
              workflowId={}
              collibraBusinessTerms={}
              collibraSourceSystems={}
              databricksPhysicalDatasets={}
              businessRulesReservedForSttm={}
              dataQualityRulesReservedForSttm={}
            """, workflowId, businessTerms.size(), sourceSystems.size(), physicalDatasets.size(),
        safeList(canonicalBrd.businessRules()).size(),
        safeList(canonicalBrd.dataQualityRules()).size());

    try {

      String categorizedPayload =

          objectMapper.writeValueAsString(request);

      return validationAgent.validateConcepts(

          categorizedPayload);

    } catch (JsonProcessingException exception) {

      throw new IllegalStateException(

          "Failed to serialize governance validation request",

          exception);
    }
  }

  private void validateCanonicalBrd(

      CanonicalBrd canonicalBrd

  ) {

    Objects.requireNonNull(

        canonicalBrd,

        "Canonical BRD must not be null");

    Objects.requireNonNull(

        canonicalBrd.artifact(),

        "Canonical BRD artifact metadata must not be null");

    Objects.requireNonNull(

        canonicalBrd.artifact().workflowId(),

        "Canonical BRD workflow ID must not be null");

    if (

        canonicalBrd.validation() != null

            && !canonicalBrd.validation().valid()

    ) {

      throw new IllegalArgumentException(

          "Cannot validate an invalid canonical BRD: "

              + canonicalBrd.validation().errors());
    }
  }

  private static <T> List<T> safeList(

      List<T> values

  ) {

    return values == null

        ? List.of()

        : values;
  }

  public record ValidationRequest(

      String workflowId,

      CollibraValidationScope collibra,

      DatabricksValidationScope databricks

  ) {

  }

  public record CollibraValidationScope(

      List<BusinessTermItem> businessTerms,

      List<SourceSystemItem> sourceSystems,

      List<BusinessRuleItem> businessRules,

      List<DataQualityRuleItem> dataQualityRules

  ) {

  }

  public record DatabricksValidationScope(

      List<PhysicalDatasetItem> sourceDatasets

  ) {

  }

  public record BusinessTermItem(

      String candidateId,

      String name,

      String conceptType,

      String relatedEntity

  ) {

  }

  public record SourceSystemItem(

      String systemId,

      String name,

      String description

  ) {

  }

  public record BusinessRuleItem(

      String ruleId,

      String title,

      String description,

      String relatedEntity

  ) {

  }

  public record DataQualityRuleItem(

      String ruleId,

      String title,

      String description,

      String relatedAttribute,

      String ruleType,

      String severity

  ) {

  }

  public record PhysicalDatasetItem(

      String datasetId,

      String catalog,

      String schema,

      String table,

      String qualifiedName,

      String sourceSystem,

      String businessMeaning

  ) {

  }
}