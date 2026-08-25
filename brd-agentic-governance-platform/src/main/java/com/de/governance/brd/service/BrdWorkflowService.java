package com.de.governance.brd.service;

import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.entities.BrdWorkflowEntity;
import com.de.governance.brd.enums.BrdWorkflowStatus;
import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.model.CanonicalizationResult;
import com.de.governance.brd.repositories.BrdWorkflowRepository;
import com.de.governance.brd.sttm.SttmGenerationService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class BrdWorkflowService {

  private final BrdWorkflowRepository brdWorkflowRepository;

  private final BrdValidationService brdValidationService;

  private final SttmGenerationService sttmGenerationService;

  private final ObjectMapper objectMapper;

  /**
   * Save canonical JSON once after BRD upload.
   */
  @Transactional
  public WorkflowView saveCanonical(CanonicalizationResult result, String filename) {

    if (result == null || result.artifact() == null) {

      throw new BrdException("CANONICAL_ARTIFACT_REQUIRED", HttpStatus.BAD_REQUEST,
          "Canonical BRD is required");
    }

    CanonicalBrd canonicalBrd = result.artifact();

    UUID workflowId = canonicalBrd.artifact().workflowId();

    UUID documentId = canonicalBrd.artifact().documentId();

    if (brdWorkflowRepository.existsById(workflowId)) {

      throw new BrdException("WORKFLOW_ALREADY_EXISTS", HttpStatus.CONFLICT,
          "Workflow already exists: " + workflowId);
    }

    BrdWorkflowStatus initialStatus =
        "SEALED".equalsIgnoreCase(result.status()) ? BrdWorkflowStatus.CANONICAL_READY
            : BrdWorkflowStatus.QUARANTINED;

    BrdWorkflowEntity entity = new BrdWorkflowEntity();

    entity.setWorkflowId(workflowId);

    entity.setDocumentId(documentId);

    entity.setFileName(filename);

    entity.setCanonicalJson(objectMapper.valueToTree(canonicalBrd));

    entity.setStatus(initialStatus);

    try {

      BrdWorkflowEntity savedEntity = brdWorkflowRepository.saveAndFlush(entity);

      log.info("BRD_WORKFLOW_CREATED " + "documentId={} workflowId={} status={}", documentId,
          workflowId, initialStatus);

      return toView(savedEntity);

    } catch (DataIntegrityViolationException exception) {

      throw new BrdException("WORKFLOW_PERSISTENCE_FAILED", HttpStatus.CONFLICT,
          "Unable to save BRD workflow", exception);
    }
  }

  /**
   * Run Collibra and Databricks agents only after the user clicks Run Validation.
   * <p>
   * If validation JSON is already compiled for this document, return the stored result instead of
   * re-querying the agents.
   * <p>
   * Intentionally not annotated with @Transactional: external agent execution must not hold an open
   * database transaction.
   */
  public WorkflowView runValidation(UUID documentId) {

    BrdWorkflowEntity existing = loadEntity(documentId);
    if (hasReusableValidation(existing)) {
      log.info("BRD_WORKFLOW_VALIDATION_CACHE_HIT documentId={} workflowId={} status={}",
          existing.getDocumentId(), existing.getWorkflowId(), existing.getStatus());
      return toView(existing, true);
    }

    int updated = brdWorkflowRepository.startValidation(documentId,
        BrdWorkflowStatus.VALIDATION_RUNNING,
        List.of(BrdWorkflowStatus.CANONICAL_READY, BrdWorkflowStatus.VALIDATION_COMPLETED,
            BrdWorkflowStatus.VALIDATION_FAILED), Instant.now());

    if (updated == 0) {
      throw new BrdException("VALIDATION_NOT_ALLOWED", HttpStatus.CONFLICT,
          "Workflow is not in a state that allows validation");
    }

    try {

      BrdWorkflowEntity workflow = loadEntity(documentId);

      CanonicalBrd canonicalBrd = toCanonicalBrd(workflow.getCanonicalJson());

      BrdValidationService.ValidationExecutionResult result = brdValidationService.validate(
          canonicalBrd);

      workflow.setValidationJson(result.validationReport());

      workflow.setStatus(BrdWorkflowStatus.VALIDATION_COMPLETED);

      BrdWorkflowEntity savedWorkflow = brdWorkflowRepository.saveAndFlush(workflow);

      log.info("BRD_WORKFLOW_VALIDATION_COMPLETED " + "documentId={} workflowId={}",
          savedWorkflow.getDocumentId(), savedWorkflow.getWorkflowId());
      return toView(savedWorkflow, false);
    } catch (Exception exception) {
      markFailed(documentId, BrdWorkflowStatus.VALIDATION_RUNNING,
          BrdWorkflowStatus.VALIDATION_FAILED);
      log.error("BRD_WORKFLOW_VALIDATION_FAILED documentId={}", documentId, exception);
      if (exception instanceof BrdException brdException) {
        throw brdException;
      }

      throw new BrdException("VALIDATION_FAILED", HttpStatus.INTERNAL_SERVER_ERROR,
          "Collibra and Databricks validation failed", exception);
    }
  }

  private boolean hasReusableValidation(BrdWorkflowEntity entity) {
    if (entity.getValidationJson() == null || entity.getValidationJson().isNull()) {
      return false;
    }
    BrdWorkflowStatus status = entity.getStatus();
    return status == BrdWorkflowStatus.VALIDATION_COMPLETED
        || status == BrdWorkflowStatus.VALIDATION_APPROVED
        || status == BrdWorkflowStatus.STTM_RUNNING || status == BrdWorkflowStatus.STTM_GENERATED
        || status == BrdWorkflowStatus.STTM_FAILED;
  }

  /**
   * Approve completed validation and gap analysis.
   */
  public WorkflowView approveValidation(UUID documentId, String approvedBy) {

    if (approvedBy == null || approvedBy.isBlank()) {
      throw new BrdException("APPROVER_REQUIRED", HttpStatus.BAD_REQUEST,
          "Approver name is required");
    }

    int updated = brdWorkflowRepository.approveValidation(documentId,
        BrdWorkflowStatus.VALIDATION_COMPLETED, BrdWorkflowStatus.VALIDATION_APPROVED,
        approvedBy.trim(), Instant.now());

    if (updated == 0) {
      throw new BrdException("APPROVAL_NOT_ALLOWED", HttpStatus.CONFLICT,
          "Validation must complete before approval");
    }

    BrdWorkflowEntity approvedWorkflow = loadEntity(documentId);

    log.info("BRD_WORKFLOW_VALIDATION_APPROVED " + "documentId={} workflowId={} approvedBy={}",
        approvedWorkflow.getDocumentId(), approvedWorkflow.getWorkflowId(),
        approvedWorkflow.getApprovedBy());

    return toView(approvedWorkflow);
  }

  /**
   * Run STTM generation only after approval.
   * <p>
   * If validation completed but was not yet approved, approve it automatically so the STTM button
   * can proceed in one step. If STTM JSON already exists, return the stored result.
   */
  public WorkflowView generateSttm(UUID documentId) {
    return generateSttm(documentId, "Governance Admin", false);
  }

  public WorkflowView generateSttm(UUID documentId, String approvedBy) {
    return generateSttm(documentId, approvedBy, false);
  }

  public WorkflowView generateSttm(UUID documentId, String approvedBy, boolean regenerate) {

    BrdWorkflowEntity existing = loadEntity(documentId);
    if (!regenerate && hasReusableSttm(existing)) {
      log.info("BRD_WORKFLOW_STTM_CACHE_HIT documentId={} workflowId={} status={}",
          existing.getDocumentId(), existing.getWorkflowId(), existing.getStatus());
      return toView(existing, true);
    }

    if (existing.getStatus() == BrdWorkflowStatus.VALIDATION_COMPLETED) {
      String approver = approvedBy == null || approvedBy.isBlank() ? "Governance Admin" : approvedBy.trim();
      approveValidation(documentId, approver);
      log.info("BRD_WORKFLOW_AUTO_APPROVED_FOR_STTM documentId={} approvedBy={}", documentId, approver);
    }

    int updated = brdWorkflowRepository.startSttmGeneration(documentId,
        BrdWorkflowStatus.STTM_RUNNING,
        regenerate
            ? List.of(BrdWorkflowStatus.VALIDATION_APPROVED, BrdWorkflowStatus.STTM_FAILED,
                BrdWorkflowStatus.STTM_GENERATED)
            : List.of(BrdWorkflowStatus.VALIDATION_APPROVED, BrdWorkflowStatus.STTM_FAILED),
        Instant.now());

    if (updated == 0) {
      BrdWorkflowEntity current = loadEntity(documentId);
      throw new BrdException("STTM_NOT_ALLOWED", HttpStatus.CONFLICT,
          "STTM is not allowed for workflow status " + current.getStatus()
              + ". Complete validation first, then generate STTM.");
    }

    try {

      BrdWorkflowEntity workflow = loadEntity(documentId);

      CanonicalBrd canonicalBrd = toCanonicalBrd(workflow.getCanonicalJson());

      Object sttmResult = sttmGenerationService.generate(canonicalBrd,
          workflow.getValidationJson());

      JsonNode sttmJson = normalizeJson(sttmResult);

      workflow.setSttmJson(sttmJson);

      workflow.setStatus(BrdWorkflowStatus.STTM_GENERATED);

      BrdWorkflowEntity savedWorkflow = brdWorkflowRepository.saveAndFlush(workflow);

      log.info("BRD_WORKFLOW_STTM_GENERATED " + "documentId={} workflowId={}",
          savedWorkflow.getDocumentId(), savedWorkflow.getWorkflowId());

      return toView(savedWorkflow, false);
    } catch (Exception exception) {
      markFailed(documentId, BrdWorkflowStatus.STTM_RUNNING, BrdWorkflowStatus.STTM_FAILED);
      log.error("BRD_WORKFLOW_STTM_GENERATION_FAILED documentId={}", documentId, exception);
      if (exception instanceof BrdException brdException) {
        throw brdException;
      }
      throw new BrdException("STTM_GENERATION_FAILED", HttpStatus.INTERNAL_SERVER_ERROR,
          "STTM generation failed", exception);
    }
  }

  private boolean hasReusableSttm(BrdWorkflowEntity entity) {
    if (entity.getSttmJson() == null || entity.getSttmJson().isNull()) {
      return false;
    }
    return entity.getStatus() == BrdWorkflowStatus.STTM_GENERATED;
  }

  /**
   * Read the entire persisted workflow for the UI.
   */
  public WorkflowView findByDocumentId(UUID documentId) {
    return toView(loadEntity(documentId));
  }

  /**
   * List all persisted BRD workflows newest-first for the Overview gallery.
   */
  public List<BrdWorkflowSummary> listWorkflowSummaries() {
    return brdWorkflowRepository.findAllByOrderByUpdatedAtDesc().stream()
        .map(this::toSummary)
        .toList();
  }

  private BrdWorkflowSummary toSummary(BrdWorkflowEntity entity) {
    String title = null;
    if (entity.getCanonicalJson() != null && !entity.getCanonicalJson().isNull()) {
      title = entity.getCanonicalJson().path("document").path("title").asText(null);
      if (title == null || title.isBlank()) {
        title = entity.getCanonicalJson().path("document").path("project").asText(null);
      }
    }
    if (title == null || title.isBlank()) {
      title = entity.getFileName();
    }

    return new BrdWorkflowSummary(
        entity.getDocumentId(),
        entity.getWorkflowId(),
        entity.getFileName(),
        title,
        entity.getStatus(),
        entity.getCanonicalJson() != null && !entity.getCanonicalJson().isNull(),
        entity.getValidationJson() != null && !entity.getValidationJson().isNull(),
        entity.getSttmJson() != null && !entity.getSttmJson().isNull(),
        entity.getLineageJson() != null && !entity.getLineageJson().isNull(),
        entity.getApprovedBy(),
        entity.getApprovedAt(),
        entity.getCreatedAt(),
        entity.getUpdatedAt());
  }

  /**
   * Read workflow directly by workflow ID if needed.
   */
  public WorkflowView findByWorkflowId(

      UUID workflowId

  ) {

    BrdWorkflowEntity workflow = brdWorkflowRepository.findById(workflowId).orElseThrow(
        () -> new BrdException("WORKFLOW_NOT_FOUND", HttpStatus.NOT_FOUND,
            "No workflow exists for workflowId: " + workflowId));

    return toView(workflow);
  }

  private BrdWorkflowEntity loadEntity(UUID documentId) {
    return brdWorkflowRepository.findByDocumentId(documentId).orElseThrow(
        () -> new BrdException("WORKFLOW_NOT_FOUND", HttpStatus.NOT_FOUND,
            "No workflow exists for documentId: " + documentId));
  }

  private CanonicalBrd toCanonicalBrd(JsonNode canonicalJson) {

    if (canonicalJson == null || canonicalJson.isNull()) {

      throw new BrdException("CANONICAL_JSON_MISSING", HttpStatus.CONFLICT,
          "The workflow does not contain canonical JSON");
    }

    try {
      return objectMapper.treeToValue(canonicalJson, CanonicalBrd.class);
    } catch (Exception exception) {
      throw new BrdException("CANONICAL_JSON_INVALID", HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to deserialize stored canonical JSON", exception);
    }
  }

  private JsonNode normalizeJson(Object value) {

    if (value == null) {
      throw new BrdException("EMPTY_AGENT_RESPONSE", HttpStatus.BAD_GATEWAY,
          "The agent returned an empty response");
    }

    try {

      JsonNode jsonNode;

      if (value instanceof JsonNode existingJson) {
        jsonNode = existingJson;
      } else if (value instanceof String jsonText) {
        jsonNode = objectMapper.readTree(jsonText);
      } else {
        jsonNode = objectMapper.valueToTree(value);
      }

      if (jsonNode == null || !jsonNode.isObject()) {
        throw new BrdException("INVALID_AGENT_RESPONSE", HttpStatus.BAD_GATEWAY,
            "The agent response must be a JSON object");
      }

      return jsonNode;
    } catch (BrdException exception) {
      throw exception;
    } catch (Exception exception) {
      throw new BrdException("INVALID_AGENT_JSON", HttpStatus.BAD_GATEWAY,
          "The agent response is not valid JSON", exception);
    }
  }

  private void markFailed(

      UUID documentId,

      BrdWorkflowStatus expectedStatus,

      BrdWorkflowStatus failedStatus

  ) {

    brdWorkflowRepository.markFailed(

        documentId,

        expectedStatus,

        failedStatus,

        Instant.now());
  }

  private WorkflowView toView(BrdWorkflowEntity entity) {
    return toView(entity, false);
  }

  private WorkflowView toView(BrdWorkflowEntity entity, boolean reused) {
    return new WorkflowView(entity.getWorkflowId(), entity.getDocumentId(), entity.getFileName(),
        entity.getCanonicalJson(), entity.getValidationJson(), entity.getSttmJson(),
        entity.getLineageJson(),
        entity.getStatus(), entity.getApprovedBy(), entity.getApprovedAt(), entity.getCreatedAt(),
        entity.getUpdatedAt(), reused);
  }

  public record WorkflowView(UUID workflowId, UUID documentId, String fileName,
                             JsonNode canonicalJson, JsonNode validationJson, JsonNode sttmJson,
                             JsonNode lineageJson,
                             BrdWorkflowStatus status, String approvedBy, Instant approvedAt,
                             Instant createdAt, Instant updatedAt, boolean reused) {

  }

  public record BrdWorkflowSummary(UUID documentId, UUID workflowId, String fileName,
                                   String documentTitle, BrdWorkflowStatus status,
                                   boolean hasCanonical, boolean hasValidation, boolean hasSttm,
                                   boolean hasLineage,
                                   String approvedBy, Instant approvedAt, Instant createdAt,
                                   Instant updatedAt) {

  }
}