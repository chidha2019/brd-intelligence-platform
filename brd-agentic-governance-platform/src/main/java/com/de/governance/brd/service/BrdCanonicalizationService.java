package com.de.governance.brd.service;

import com.de.governance.brd.audit.ExtractionAuditService;
import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.canonical.CanonicalBrdAssembler;
import com.de.governance.brd.canonical.CanonicalBrdValidator;
import com.de.governance.brd.entities.BrdWorkflowEntity;
import com.de.governance.brd.enums.BrdWorkflowStatus;
import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.model.CanonicalizationResult;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.parser.DocumentSectionParser;
import com.de.governance.brd.persistence.CanonicalArtifactRepository;
import com.de.governance.brd.repositories.BrdWorkflowRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class BrdCanonicalizationService {

  private final DocumentSectionParser documentSectionParser;
  private final CanonicalBrdAssembler canonicalBrdAssembler;
  private final CanonicalBrdValidator canonicalBrdValidator;
  private final ArtifactSealService artifactSealService;
  private final ExtractionAuditService extractionAuditService;
  private final CanonicalArtifactRepository canonicalArtifactRepository;
  private final BrdWorkflowRepository brdWorkflowRepository;
  private final ObjectMapper objectMapper;

  @Transactional
  public CanonicalizationResult canonicalize(byte[] content, String filename, UUID workflowId) {
    validateInput(content, filename);

    Optional<BrdWorkflowEntity> existing = brdWorkflowRepository.findFirstByFileNameIgnoreCaseOrderByCreatedAtDesc(
        filename.trim());

    if (existing.isPresent() && existing.get().getCanonicalJson() != null && !existing.get()
        .getCanonicalJson().isNull()) {
      return reuseStoredCanonical(existing.get());
    }

    long started = System.currentTimeMillis();
    UUID documentId = UUID.randomUUID();
    UUID resolvedWorkflowId = workflowId != null ? workflowId : UUID.randomUUID();
    String sourceHash = artifactSealService.sourceHash(content);
    Instant extractedAt = Instant.now();

    ParsedDocument parsed = documentSectionParser.parse(content, filename);
    CanonicalBrd drafted = canonicalBrdAssembler.assemble(parsed, documentId, resolvedWorkflowId,
        sourceHash, extractedAt);
    CanonicalBrd.ValidationSummary summary = canonicalBrdValidator.validate(drafted, parsed);
    String status = summary.valid() ? "SEALED" : "QUARANTINED";
    CanonicalBrd canonicalBrd = drafted.withStatusAndValidation(status, summary);
    String seal = artifactSealService.seal(canonicalBrd);

    long durationMillis = System.currentTimeMillis() - started;
    CanonicalizationResult result = new CanonicalizationResult(status, seal, durationMillis,
        canonicalBrd, false);

    canonicalArtifactRepository.save(result);
    persistCanonicalWorkflow(canonicalBrd, filename, summary.valid());
    extractionAuditService.completed(canonicalBrd, durationMillis, seal);

    log.info("BRD_CANONICALIZED documentId={} workflowId={} status={} durationMs={}", documentId,
        resolvedWorkflowId, status, durationMillis);

    return result;
  }

  private CanonicalizationResult reuseStoredCanonical(BrdWorkflowEntity workflow) {
    try {
      CanonicalBrd canonicalBrd = objectMapper.treeToValue(workflow.getCanonicalJson(),
          CanonicalBrd.class);
      String seal = artifactSealService.seal(canonicalBrd);
      String status = canonicalBrd.artifact().status();
      CanonicalizationResult result = new CanonicalizationResult(status, seal, 0L, canonicalBrd,
          true);
      canonicalArtifactRepository.save(result);
      log.info("BRD_CANONICAL_CACHE_HIT documentId={} workflowId={} fileName={}",
          workflow.getDocumentId(), workflow.getWorkflowId(), workflow.getFileName());
      return result;
    } catch (Exception exception) {
      throw new BrdException("CANONICAL_RELOAD_FAILED", HttpStatus.INTERNAL_SERVER_ERROR,
          "Failed to reload stored canonical JSON for file: " + workflow.getFileName(), exception);
    }
  }

  private void persistCanonicalWorkflow(CanonicalBrd canonicalBrd, String filename,
      boolean structurallyValid) {
    UUID workflowId = canonicalBrd.artifact().workflowId();
    UUID documentId = canonicalBrd.artifact().documentId();
    if (brdWorkflowRepository.existsById(workflowId)) {
      throw new BrdException("WORKFLOW_ALREADY_EXISTS", HttpStatus.CONFLICT,
          "A BRD workflow already exists for workflowId: " + workflowId);
    }

    BrdWorkflowEntity workflow = new BrdWorkflowEntity();
    workflow.setWorkflowId(workflowId);
    workflow.setDocumentId(documentId);
    workflow.setFileName(filename);
    workflow.setCanonicalJson(objectMapper.valueToTree(canonicalBrd));
    workflow.setStatus(
        structurallyValid ? BrdWorkflowStatus.CANONICAL_READY : BrdWorkflowStatus.QUARANTINED);

    brdWorkflowRepository.saveAndFlush(workflow);

    log.info("BRD_CANONICAL_JSON_PERSISTED documentId={} workflowId={} status={}", documentId,
        workflowId, workflow.getStatus());
  }

  private void validateInput(byte[] content, String filename) {
    if (content == null || content.length == 0) {
      throw new BrdException("EMPTY_DOCUMENT", HttpStatus.BAD_REQUEST, "The uploaded BRD is empty");
    }
    if (filename == null || filename.isBlank()) {
      throw new BrdException("MISSING_FILENAME", HttpStatus.BAD_REQUEST,
          "The uploaded BRD filename is required");
    }
  }
}
