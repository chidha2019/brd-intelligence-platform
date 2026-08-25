package com.de.governance.brd.audit;

import com.de.governance.brd.canonical.CanonicalBrd;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class ExtractionAuditService {

  private static final Logger log = LoggerFactory.getLogger(ExtractionAuditService.class);

  public void completed(CanonicalBrd canonical, long durationMillis, String seal) {
    log.info("BRD_CANONICALIZATION_COMPLETED documentId={} workflowId={} status={} "
            + "durationMillis={} sections={} sourceSystems={} sourceDatasets={} entities={} "
            + "requirements={} businessRules={} dqRules={} acceptanceCriteria={} "
            + "evidenceChecks={} warnings={} seal={}",
        canonical.artifact().documentId(), canonical.artifact().workflowId(),
        canonical.artifact().status(), durationMillis, canonical.sections().size(),
        canonical.sourceSystems().size(), canonical.sourceDatasets().size(),
        canonical.businessEntities().size(), canonical.businessRequirements().size(),
        canonical.businessRules().size(), canonical.dataQualityRules().size(),
        canonical.acceptanceCriteria().size(), canonical.validation().checkedEvidenceCount(),
        canonical.validation().warnings().size(), seal);
  }
}
