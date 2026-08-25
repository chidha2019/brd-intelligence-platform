package com.de.governance.brd.api;

import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.model.CanonicalizationResult;
import com.de.governance.brd.service.BrdCanonicalizationService;
import com.de.governance.brd.service.BrdWorkflowService;
import java.io.IOException;
import java.nio.file.Path;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/brd/documents")
@RequiredArgsConstructor
public class BrdCanonicalController {

  private final BrdWorkflowService brdWorkflowService;
  private final BrdCanonicalizationService brdCanonicalizationService;

  @PostMapping(value = "/canonicalize", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public CanonicalizationResult canonicalize(@RequestParam("file") MultipartFile file,
      @RequestParam(name = "workflowId", required = false) UUID workflowId) {
    return brdCanonicalizationService.canonicalize(bytes(file), safeFilename(file), workflowId);
  }

  @GetMapping
  public java.util.List<BrdWorkflowService.BrdWorkflowSummary> listDocuments() {
    return brdWorkflowService.listWorkflowSummaries();
  }

  @PostMapping("/{documentId}/validate")
  public BrdWorkflowService.WorkflowView runValidation(@PathVariable UUID documentId) {
    return brdWorkflowService.runValidation(documentId);
  }

  @PostMapping("/{documentId}/approve")
  public BrdWorkflowService.WorkflowView approveValidation(@PathVariable UUID documentId,
      @RequestBody(required = false) ApprovalRequest request) {
    String approvedBy = request != null && request.approvedBy() != null && !request.approvedBy().isBlank()
        ? request.approvedBy()
        : "Governance Admin";
    return brdWorkflowService.approveValidation(documentId, approvedBy);
  }

  @GetMapping("/{documentId}")
  public BrdWorkflowService.WorkflowView getWorkflow(@PathVariable UUID documentId) {
    return brdWorkflowService.findByDocumentId(documentId);
  }

  private String safeFilename(MultipartFile file) {
    String original = file.getOriginalFilename();
    if (original == null || original.isBlank()) {
      throw new BrdException("MISSING_FILENAME", HttpStatus.BAD_REQUEST,
          "An uploaded BRD filename is required");
    }
    return Path.of(original).getFileName().toString();
  }

  private byte[] bytes(MultipartFile file) {
    try {
      return file.getBytes();
    } catch (IOException exception) {
      throw new BrdException("UPLOAD_READ_FAILED", HttpStatus.BAD_REQUEST,
          "Unable to read the uploaded BRD file", exception);
    }
  }

  public record ApprovalRequest(String approvedBy) {
  }
}
