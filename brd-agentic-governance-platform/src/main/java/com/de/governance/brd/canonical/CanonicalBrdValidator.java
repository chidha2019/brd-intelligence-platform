package com.de.governance.brd.canonical;

import com.de.governance.brd.config.BrdCanonicalProperties;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.parser.TextNormalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import org.springframework.stereotype.Component;

/**
 * Deterministic evidence/completeness gate; no unsupported value can be approved.
 */
@Component
public class CanonicalBrdValidator {

  private final BrdCanonicalProperties properties;
  private final TextNormalizer normalizer;

  public CanonicalBrdValidator(BrdCanonicalProperties properties, TextNormalizer normalizer) {
    this.properties = properties;
    this.normalizer = normalizer;
  }

  public CanonicalBrd.ValidationSummary validate(CanonicalBrd canonical, ParsedDocument source) {
    List<String> errors = new ArrayList<>();
    List<String> warnings = new ArrayList<>();
    if (canonical.document().title() == null || canonical.document().title().isBlank()) {
      warnings.add("Document title could not be extracted deterministically");
    }
    require(properties.requireSourceSystems(), canonical.sourceSystems().isEmpty(),
        "At least one explicitly documented source system is required", errors);
    require(properties.requireBusinessEntities(), canonical.businessEntities().isEmpty(),
        "At least one explicitly documented business entity is required", errors);
    require(properties.requireBusinessRequirements(), canonical.businessRequirements().isEmpty(),
        "At least one FR-prefixed business requirement is required", errors);
    require(properties.requireBusinessRules(), canonical.businessRules().isEmpty(),
        "At least one BR-prefixed business rule is required", errors);
    require(properties.requireDataQualityRules(), canonical.dataQualityRules().isEmpty(),
        "At least one DQ-prefixed data-quality rule is required", errors);
    if (canonical.sourceDatasets().isEmpty()) {
      warnings.add("No source dataset table was found");
    }
    if (canonical.acceptanceCriteria().isEmpty()) {
      warnings.add("No AC-prefixed acceptance criteria were found");
    }

    checkUnique(canonical.businessRequirements(), CanonicalBrd.BusinessRequirement::requirementId,
        "business requirement", errors);
    checkUnique(canonical.businessRules(), CanonicalBrd.BusinessRule::ruleId, "business rule",
        errors);
    checkUnique(canonical.dataQualityRules(), CanonicalBrd.DataQualityRule::ruleId,
        "data-quality rule", errors);
    checkUnique(canonical.acceptanceCriteria(), CanonicalBrd.AcceptanceCriterion::criterionId,
        "acceptance criterion", errors);

    Set<String> validSections = new HashSet<>();
    canonical.sections().forEach(section -> validSections.add(section.sectionId()));
    List<CanonicalBrd.Evidence> evidence = collectEvidence(canonical);
    for (CanonicalBrd.Evidence item : evidence) {
      if (item == null || item.quote() == null || item.quote().isBlank()) {
        errors.add("Extracted item is missing its supporting evidence");
        continue;
      }
      if (!validSections.contains(item.sectionId())) {
        errors.add("Evidence references an unknown section: " + item.sectionId());
      }
      if (!normalizer.containsNormalized(source.fullText(), item.quote())) {
        errors.add("Evidence is not present in the source document at " + item.locator());
      }
    }

    for (CanonicalBrd.SourceDataset dataset : canonical.sourceDatasets()) {
      if (!normalizer.containsNormalized(dataset.evidence().quote(), dataset.table())) {
        errors.add("Dataset name is not present in its source evidence: " + dataset.table());
      }
      if ((dataset.catalog() == null || dataset.schema() == null)
          && dataset.qualifiedName() != null) {
        errors.add("A qualified dataset name was produced without observed catalog and schema");
      }
    }
    for (CanonicalBrd.BusinessEntity entity : canonical.businessEntities()) {
      if (entity.attributes().isEmpty()) {
        warnings.add("Business entity has no explicitly documented attributes: " + entity.name());
      }
      for (CanonicalBrd.BusinessAttribute attribute : entity.attributes()) {
        if (!normalizer.containsNormalized(attribute.evidence().quote(), attribute.name())) {
          errors.add("Attribute is not present in its evidence: " + attribute.name());
        }
      }
    }
    return new CanonicalBrd.ValidationSummary(errors.isEmpty(), List.copyOf(errors),
        List.copyOf(warnings), evidence.size(), canonical.document().sourceSha256());
  }

  private void require(boolean enabled, boolean failed, String message, List<String> errors) {
    if (enabled && failed) {
      errors.add(message);
    }
  }

  private <T> void checkUnique(List<T> items, Function<T, String> key, String label,
      List<String> errors) {
    Set<String> seen = new HashSet<>();
    for (T item : items) {
      String identifier = key.apply(item);
      if (identifier == null || !seen.add(identifier)) {
        errors.add("Missing or duplicate " + label + " identifier: " + identifier);
      }
    }
  }

  private List<CanonicalBrd.Evidence> collectEvidence(CanonicalBrd item) {
    List<CanonicalBrd.Evidence> evidence = new ArrayList<>(item.document().evidence());
    item.businessObjectives().forEach(value -> evidence.add(value.evidence()));
    item.scope().included().forEach(value -> evidence.add(value.evidence()));
    item.scope().excluded().forEach(value -> evidence.add(value.evidence()));
    item.sourceSystems().forEach(value -> evidence.add(value.evidence()));
    item.sourceDatasets().forEach(value -> evidence.add(value.evidence()));
    item.businessEntities().forEach(value -> {
      evidence.add(value.evidence());
      value.attributes().forEach(attribute -> evidence.add(attribute.evidence()));
    });
    item.businessRequirements().forEach(value -> evidence.add(value.evidence()));
    item.businessRules().forEach(value -> evidence.add(value.evidence()));
    item.dataQualityRules().forEach(value -> evidence.add(value.evidence()));
    item.businessTermCandidates().forEach(value -> evidence.add(value.evidence()));
    item.governanceRequirements().forEach(value -> evidence.add(value.evidence()));
    item.securityRequirements().forEach(value -> evidence.add(value.evidence()));
    item.nonfunctionalRequirements().forEach(value -> evidence.add(value.evidence()));
    item.acceptanceCriteria().forEach(value -> evidence.add(value.evidence()));
    item.openDecisions().forEach(value -> evidence.add(value.evidence()));
    item.approvalRequirements().forEach(value -> evidence.add(value.evidence()));
    return evidence;
  }
}
