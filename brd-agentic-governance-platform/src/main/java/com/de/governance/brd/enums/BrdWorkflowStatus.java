package com.de.governance.brd.enums;

public enum BrdWorkflowStatus {

  /**
   * BRD was parsed, canonical JSON was generated and saved, and the workflow is ready for
   * governance validation.
   */
  CANONICAL_READY,

  /**
   * Canonical JSON failed deterministic structural validation. Governance validation cannot
   * proceed.
   */
  QUARANTINED,

  /**
   * Collibra and Databricks validation agents are executing.
   */
  VALIDATION_RUNNING,

  /**
   * Validation and gap analysis completed. Results are available for review.
   */
  VALIDATION_COMPLETED,

  /**
   * Validation failed and can be retried.
   */
  VALIDATION_FAILED,

  /**
   * A user approved the validation and gap-analysis results. STTM generation is allowed.
   */
  VALIDATION_APPROVED,

  /**
   * The STTM generation agent is executing.
   */
  STTM_RUNNING,

  /**
   * STTM generation completed successfully.
   */
  STTM_GENERATED,

  /**
   * STTM generation failed and can be retried.
   */
  STTM_FAILED
}