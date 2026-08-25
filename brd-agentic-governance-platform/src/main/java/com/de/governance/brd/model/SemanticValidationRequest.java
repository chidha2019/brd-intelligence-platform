package com.de.governance.brd.model;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record SemanticValidationRequest(
    @NotBlank String workflowStage,
    UUID documentId,
    UUID workflowId,
    String artifactVersion,
    String artifactSeal,
    @NotNull @Valid ExecutionRules executionRules,
    @NotNull CanonicalBrdInput canonicalBrd,
    boolean refreshSnapshot) {

  public record ExecutionRules(boolean readOnly, boolean createPhysicalAssets,
                               boolean createBusinessTerms, boolean approveArtifacts,
                               boolean advanceWorkflowStage) {

  }
}
