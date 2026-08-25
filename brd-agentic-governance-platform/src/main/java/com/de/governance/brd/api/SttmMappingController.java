package com.de.governance.brd.api;


import com.de.governance.brd.service.BrdWorkflowService;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.UUID;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/brd/documents/{documentId}/sttm")
@RequiredArgsConstructor
public class SttmMappingController {

  private final BrdWorkflowService workflowService;

  /**
   * Generate STTM. If validation is completed but not yet approved, it is approved automatically.
   */
  @PostMapping("/generate")
  public BrdWorkflowService.WorkflowView generate(@PathVariable UUID documentId,
      @RequestParam(name = "approvedBy", required = false) String approvedBy,
      @RequestParam(name = "regenerate", defaultValue = "false") boolean regenerate) {
    return workflowService.generateSttm(documentId, approvedBy, regenerate);
  }

  /**
   * Return previously generated STTM JSON.
   */
  @GetMapping
  public JsonNode getSttm(@PathVariable UUID documentId) {
    return workflowService.findByDocumentId(documentId).sttmJson();
  }
}
