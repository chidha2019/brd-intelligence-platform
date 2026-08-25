package com.de.governance.brd.canonical;

import com.de.governance.brd.config.BrdCanonicalProperties;
import com.de.governance.brd.extractor.AcceptanceCriteriaExtractor;
import com.de.governance.brd.extractor.ApprovalRequirementExtractor;
import com.de.governance.brd.extractor.BusinessEntityExtractor;
import com.de.governance.brd.extractor.BusinessObjectiveExtractor;
import com.de.governance.brd.extractor.BusinessRequirementExtractor;
import com.de.governance.brd.extractor.BusinessRuleExtractor;
import com.de.governance.brd.extractor.BusinessTermCandidateExtractor;
import com.de.governance.brd.extractor.DataQualityRuleExtractor;
import com.de.governance.brd.extractor.DocumentMetadataExtractor;
import com.de.governance.brd.extractor.GovernanceRequirementExtractor;
import com.de.governance.brd.extractor.NonfunctionalRequirementExtractor;
import com.de.governance.brd.extractor.OpenDecisionExtractor;
import com.de.governance.brd.extractor.ScopeExtractor;
import com.de.governance.brd.extractor.SecurityRequirementExtractor;
import com.de.governance.brd.extractor.SourceDatasetExtractor;
import com.de.governance.brd.extractor.SourceSystemExtractor;
import com.de.governance.brd.model.ParsedDocument;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

@Component
public class CanonicalBrdAssembler {

  private final BrdCanonicalProperties properties;
  private final DocumentMetadataExtractor metadata;
  private final BusinessObjectiveExtractor objectives;
  private final ScopeExtractor scope;
  private final SourceSystemExtractor sourceSystems;
  private final SourceDatasetExtractor sourceDatasets;
  private final BusinessEntityExtractor entities;
  private final BusinessRequirementExtractor requirements;
  private final BusinessRuleExtractor businessRules;
  private final DataQualityRuleExtractor qualityRules;
  private final BusinessTermCandidateExtractor terms;
  private final GovernanceRequirementExtractor governance;
  private final SecurityRequirementExtractor security;
  private final NonfunctionalRequirementExtractor nonfunctional;
  private final AcceptanceCriteriaExtractor acceptance;
  private final OpenDecisionExtractor decisions;
  private final ApprovalRequirementExtractor approvals;

  public CanonicalBrdAssembler(BrdCanonicalProperties properties,
      DocumentMetadataExtractor metadata, BusinessObjectiveExtractor objectives,
      ScopeExtractor scope, SourceSystemExtractor sourceSystems,
      SourceDatasetExtractor sourceDatasets, BusinessEntityExtractor entities,
      BusinessRequirementExtractor requirements, BusinessRuleExtractor businessRules,
      DataQualityRuleExtractor qualityRules, BusinessTermCandidateExtractor terms,
      GovernanceRequirementExtractor governance, SecurityRequirementExtractor security,
      NonfunctionalRequirementExtractor nonfunctional, AcceptanceCriteriaExtractor acceptance,
      OpenDecisionExtractor decisions, ApprovalRequirementExtractor approvals) {
    this.properties = properties;
    this.metadata = metadata;
    this.objectives = objectives;
    this.scope = scope;
    this.sourceSystems = sourceSystems;
    this.sourceDatasets = sourceDatasets;
    this.entities = entities;
    this.requirements = requirements;
    this.businessRules = businessRules;
    this.qualityRules = qualityRules;
    this.terms = terms;
    this.governance = governance;
    this.security = security;
    this.nonfunctional = nonfunctional;
    this.acceptance = acceptance;
    this.decisions = decisions;
    this.approvals = approvals;
  }

  public CanonicalBrd assemble(ParsedDocument parsed, UUID documentId, UUID workflowId,
      String sourceHash, Instant extractedAt) {
    List<CanonicalBrd.BusinessEntity> businessEntities = entities.extract(parsed);
    List<CanonicalBrd.SectionInventory> inventory = parsed.sections().stream()
        .map(section -> new CanonicalBrd.SectionInventory(section.sectionId(), section.title(),
            section.normalizedTitle(), section.ordinal(), section.blocks().size(),
            section.tableRows().size())).toList();
    return new CanonicalBrd(
        new CanonicalBrd.ArtifactMetadata(documentId, workflowId, "BRD_CANONICAL_SPECIFICATION",
            properties.schemaVersion(), properties.artifactVersion(), "EXTRACTED", extractedAt),
        metadata.extract(parsed, sourceHash),
        new CanonicalBrd.ExtractionProvenance("DETERMINISTIC_SECTION_PARSER",
            "APACHE_POI_PDFBOX", "1.0.0", false, false, extractedAt,
            List.of("DOCX", "PDF", "TXT", "MD")),
        inventory, objectives.extract(parsed), scope.extract(parsed), sourceSystems.extract(parsed),
        sourceDatasets.extract(parsed), businessEntities, requirements.extract(parsed),
        businessRules.extract(parsed), qualityRules.extract(parsed),
        terms.extract(businessEntities),
        governance.extract(parsed), security.extract(parsed), nonfunctional.extract(parsed),
        acceptance.extract(parsed), decisions.extract(parsed), approvals.extract(parsed),
        new CanonicalBrd.ValidationSummary(false, List.of(), List.of(), 0, sourceHash));
  }
}
