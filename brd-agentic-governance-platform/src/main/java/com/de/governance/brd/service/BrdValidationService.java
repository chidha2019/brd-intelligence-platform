package com.de.governance.brd.service;

import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.validate.ValidationOrchestrator;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.UUID;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class BrdValidationService {

  private final ObjectMapper objectMapper;

  private final ValidationOrchestrator validationOrchestrator;

  public ValidationExecutionResult validate(CanonicalBrd canonicalBrd) {

    validateCanonicalArtifact(canonicalBrd);

    UUID documentId = canonicalBrd.artifact().documentId();

    UUID workflowId = canonicalBrd.artifact().workflowId();

    long started = System.nanoTime();

    try {

      log.info("GOVERNANCE_VALIDATION_STARTED " + "documentId={} workflowId={}", documentId,
          workflowId);

      String agentResponse = validationOrchestrator.runValidation(canonicalBrd);

      JsonNode validationReport = parseValidationResponse(agentResponse);

      long durationMillis = (System.nanoTime() - started) / 1_000_000;

      log.info("GOVERNANCE_VALIDATION_COMPLETED " + "documentId={} workflowId={} durationMs={}",
          documentId, workflowId, durationMillis);

      return new ValidationExecutionResult(documentId, workflowId, "VALIDATION_COMPLETED",
          durationMillis, validationReport);
    } catch (BrdException exception) {
      throw exception;
    } catch (Exception exception) {
      log.error("GOVERNANCE_VALIDATION_FAILED " + "documentId={} workflowId={}", documentId,
          workflowId, exception);
      throw new BrdException("GOVERNANCE_VALIDATION_FAILED", HttpStatus.INTERNAL_SERVER_ERROR,
          "Collibra and Databricks validation failed", exception);
    }
  }

  private JsonNode parseValidationResponse(

      String response

  ) {

    if (response == null || response.isBlank()) {

      throw new BrdException("EMPTY_VALIDATION_RESPONSE", HttpStatus.BAD_GATEWAY,
          "The validation agent returned an empty response");
    }

    try {

      String normalizedResponse =

          removeMarkdownCodeFence(response);

      JsonNode validationReport =

          objectMapper.readTree(normalizedResponse);

      if (validationReport == null || !validationReport.isObject()) {

        throw new BrdException("INVALID_VALIDATION_RESPONSE", HttpStatus.BAD_GATEWAY,
            "Validation response must be a JSON object");
      }

      if (!validationReport.has("collibra")) {

        throw new BrdException("COLLIBRA_RESULT_MISSING", HttpStatus.BAD_GATEWAY,
            "Validation response does not contain Collibra results");
      }

      if (!validationReport.has("databricks")) {

        throw new BrdException("DATABRICKS_RESULT_MISSING", HttpStatus.BAD_GATEWAY,
            "Validation response does not contain Databricks results");
      }

      return validationReport;

    } catch (BrdException exception) {

      throw exception;

    } catch (Exception exception) {

      log.error("VALIDATION_RESPONSE_PARSE_FAILED responseLength={}", response.length(), exception);

      throw new BrdException("INVALID_VALIDATION_JSON", HttpStatus.BAD_GATEWAY,
          "The validation agent did not return valid JSON", exception);
    }
  }

  private String removeMarkdownCodeFence(

      String response

  ) {

    String normalized = response.trim();

    /*
     * Handle an optional UTF-8 byte-order mark.
     */
    if (normalized.startsWith("\uFEFF")) {

      normalized = normalized.substring(1).trim();
    }

    /*
     * Already plain JSON.
     */
    if (!normalized.startsWith("```")) {

      return normalized;
    }

    int openingLineEnd = normalized.indexOf('\n');

    if (openingLineEnd < 0) {

      throw new BrdException("INVALID_VALIDATION_CODE_FENCE", HttpStatus.BAD_GATEWAY,
          "The validation response contains an invalid code fence");
    }

    String openingFence = normalized

        .substring(0, openingLineEnd)

        .trim();

    if (

        !"```".equals(openingFence)

            && !"```json".equalsIgnoreCase(openingFence)

    ) {

      throw new BrdException("INVALID_VALIDATION_CODE_FENCE", HttpStatus.BAD_GATEWAY,
          "The validation response contains an unsupported code fence");
    }

    if (!normalized.endsWith("```")) {

      throw new BrdException("INVALID_VALIDATION_CODE_FENCE", HttpStatus.BAD_GATEWAY,
          "The validation response has no closing code fence");
    }

    return normalized

        .substring(

            openingLineEnd + 1,

            normalized.length() - 3)

        .trim();
  }

  private void validateCanonicalArtifact(

      CanonicalBrd canonicalBrd

  ) {

    if (canonicalBrd == null || canonicalBrd.artifact() == null) {

      throw new BrdException("CANONICAL_ARTIFACT_REQUIRED", HttpStatus.BAD_REQUEST,
          "A canonical BRD artifact is required");
    }

    if (!"SEALED".equalsIgnoreCase(

        canonicalBrd.artifact().status()

    )) {

      throw new BrdException("CANONICAL_ARTIFACT_NOT_SEALED", HttpStatus.CONFLICT,
          "Only sealed canonical BRDs can be validated");
    }
  }

  public record ValidationExecutionResult(

      UUID documentId,

      UUID workflowId,

      String status,

      long durationMillis,

      JsonNode validationReport

  ) {

  }
}