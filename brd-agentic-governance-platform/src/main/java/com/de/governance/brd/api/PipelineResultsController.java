package com.de.governance.brd.api;


import com.de.governance.brd.databricks.DatabricksSqlStatementService;
import com.de.governance.brd.model.TableGridResponse;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequestMapping("/api/v1/pipelines")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class PipelineResultsController {

  private final DatabricksSqlStatementService sqlStatementService;

  /**
   * Endpoint to fetch live table rows and schema definitions for the UI Grid. Example: GET
   * /api/v1/pipelines/results?targetTable=xpier.default.active_customer_summary&limit=50
   */
  @GetMapping("/results")
  public ResponseEntity<?> getPipelineResults(@RequestParam String pipelineId,
      @RequestParam(defaultValue = "50") int limit) {
    try {
      TableGridResponse gridData = sqlStatementService.fetchTableResults(pipelineId, limit);
      return ResponseEntity.ok(gridData);
    } catch (Exception e) {
      log.error("Failed to query pipeline id: {}", pipelineId, e);
      return ResponseEntity.internalServerError()
          .body(Map.of("error", "Failed to fetch grid data: " + e.getMessage()));
    }
  }
}