package com.de.governance.brd.model;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public record SemanticValidationReport(UUID validationId, UUID documentId, UUID workflowId,
                                       String artifactVersion, String artifactSeal,
                                       String workflowStage, String validationStatus,
                                       Instant validatedAt, long durationMillis,
                                       UUID collibraSnapshotId,
                                       List<SemanticFinding> findings,
                                       Map<String, CategoryCoverage> coverage,
                                       List<String> recommendedStewardActions,
                                       List<String> warnings,
                                       ExecutionEvidence executionEvidence) {

  public record CategoryCoverage(int checked, int matchedApproved, int matchedUnapproved,
                                 int missing, int ambiguous, int reviewRequired, int incomplete) {

  }

  public record ExecutionEvidence(boolean readOnly, int mutationsPerformed,
                                  boolean workflowAdvanced, boolean llmUsed, int toolInvocations,
                                  List<String> collibraDomainsSearched,
                                  Instant snapshotCapturedAt) {

  }
}
