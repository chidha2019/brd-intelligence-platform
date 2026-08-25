package com.de.governance.brd.semantic;

import com.de.governance.brd.agent.CollibraSemanticMatchingAgent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

@Service
public class CollibraSemanticMatchingService {

  private static final int MAX_CANDIDATES = 12;

  private final CollibraSemanticMatchingAgent semanticAgent;

  private final ObjectMapper objectMapper;

  public CollibraSemanticMatchingService(

      CollibraSemanticMatchingAgent semanticAgent,

      ObjectMapper objectMapper

  ) {

    this.semanticAgent = semanticAgent;

    this.objectMapper = objectMapper;
  }

  public String findBestMatch(

      String requestedName,

      String expectedAssetType,

      String relatedEntity,

      String businessDescription,

      List<JsonNode> availableAssets

  ) {

    try {

      List<JsonNode> compatibleAssets = availableAssets

          .stream()

          .filter(asset ->

              isCompatibleType(

                  expectedAssetType,

                  asset.path("type")

                      .path("name")

                      .asText("")
              )
          )

          .toList();

      List<JsonNode> exactMatches = compatibleAssets

          .stream()

          .filter(asset ->

              normalized(

                  asset.path("displayName")

                      .asText("")
              )

                  .equals(

                      normalized(
                          requestedName
                      )
                  )
          )

          .toList();

      if (exactMatches.size() == 1) {

        JsonNode asset =
            exactMatches.getFirst();

        if (!approved(asset)) {

          return objectMapper.writeValueAsString(

              new MatchResult(

                  "REVIEW_REQUIRED",

                  asset.path("id")

                      .asText(),

                  asset.path("displayName")

                      .asText(),

                  1.0,

                  "Exact match exists but is not approved"
              )
          );
        }

        return objectMapper.writeValueAsString(

            new MatchResult(

                "FOUND",

                asset.path("id")

                    .asText(),

                asset.path("displayName")

                    .asText(),

                1.0,

                "Exact approved asset match"
            )
        );
      }

      List<JsonNode> candidates = selectCandidates(

          requestedName,

          relatedEntity,

          compatibleAssets,

          exactMatches
      );

      if (candidates.isEmpty()) {

        return objectMapper.writeValueAsString(

            new MatchResult(

                "NOT_FOUND",

                null,

                null,

                0.0,

                "No relevant Collibra candidate was found"
            )
        );
      }

      SemanticMatchingRequest request =

          new SemanticMatchingRequest(

              requestedName,

              expectedAssetType,

              relatedEntity,

              businessDescription,

              candidates

                  .stream()

                  .map(this::candidate)

                  .toList()
          );

      String reasoningRequest =

          objectMapper.writeValueAsString(
              request
          );

      String agentResponse =

          semanticAgent.evaluate(
              reasoningRequest
          );

      MatchResult result =

          objectMapper.readValue(

              agentResponse,

              MatchResult.class
          );

      if ("MATCH".equalsIgnoreCase(
          result.status()
      )) {

        boolean suppliedCandidate = candidates

            .stream()

            .map(asset ->

                asset.path("id")

                    .asText()
            )

            .anyMatch(assetId ->

                assetId.equals(
                    result.matchedAssetId()
                )
            );

        if (!suppliedCandidate) {

          return objectMapper.writeValueAsString(

              new MatchResult(

                  "REVIEW_REQUIRED",

                  null,

                  null,

                  0.0,

                  "Model returned an asset not present in the candidate list"
              )
          );
        }

        if (result.confidence() < 0.90) {

          return objectMapper.writeValueAsString(

              new MatchResult(

                  "REVIEW_REQUIRED",

                  result.matchedAssetId(),

                  result.matchedAssetName(),

                  result.confidence(),

                  result.reason()
              )
          );
        }

        return objectMapper.writeValueAsString(

            new MatchResult(

                "FOUND",

                result.matchedAssetId(),

                result.matchedAssetName(),

                result.confidence(),

                result.reason()
            )
        );
      }

      return objectMapper.writeValueAsString(
          result
      );

    } catch (Exception exception) {

      return errorResult(
          exception.getMessage()
      );
    }
  }

  private List<JsonNode> selectCandidates(

      String requestedName,

      String relatedEntity,

      List<JsonNode> compatibleAssets,

      List<JsonNode> exactMatches

  ) {

    if (exactMatches.size() > 1) {

      return exactMatches

          .stream()

          .limit(MAX_CANDIDATES)

          .toList();
    }

    Set<String> requestedTokens = tokens(

        requestedName
            + " "
            + (
            relatedEntity == null

                ? ""

                : relatedEntity
        )
    );

    return compatibleAssets

        .stream()

        .map(asset ->

            new RankedAsset(

                asset,

                overlapScore(

                    requestedTokens,

                    searchableText(asset)
                )
            )
        )

        .filter(ranked ->
            ranked.score() > 0
        )

        .sorted((left, right) ->

            Double.compare(

                right.score(),

                left.score()
            )
        )

        .limit(MAX_CANDIDATES)

        .map(RankedAsset::asset)

        .toList();
  }

  private Candidate candidate(
      JsonNode asset
  ) {

    return new Candidate(

        asset.path("id")

            .asText(),

        asset.path("displayName")

            .asText(),

        asset.path("fullName")

            .asText(),

        asset.path("type")

            .path("name")

            .asText(),

        asset.path("domain")

            .path("name")

            .asText(),

        asset.path("status")

            .path("name")

            .asText(),

        extractDefinition(asset)
    );
  }

  private String searchableText(
      JsonNode asset
  ) {

    return asset.path("displayName")

        .asText("")

        + " "

        + asset.path("fullName")

        .asText("")

        + " "

        + extractDefinition(asset);
  }

  private String extractDefinition(
      JsonNode asset
  ) {

    JsonNode attributes = asset.path(
        "stringAttributes"
    );

    if (!attributes.isArray()) {

      return "";
    }

    List<String> descriptions =
        new ArrayList<>();

    for (JsonNode attribute : attributes) {

      String attributeType = attribute

          .path("type")

          .path("name")

          .asText("");

      if (attributeType.equalsIgnoreCase(
          "Definition"
      )

          || attributeType.equalsIgnoreCase(
          "Description"
      )) {

        descriptions.add(

            attribute.path("stringValue")

                .asText("")
        );
      }
    }

    return String.join(

        " ",

        descriptions
    );
  }

  private boolean isCompatibleType(

      String expectedAssetType,

      String actualAssetType

  ) {

    if (expectedAssetType == null

        || expectedAssetType.isBlank()

        || expectedAssetType.equalsIgnoreCase("ANY")) {

      return true;
    }

    return switch (

        normalized(expectedAssetType)

        ) {

      case "business term" -> Set.of(

              "business term",

              "business entity",

              "data attribute"
          )

          .contains(

              normalized(
                  actualAssetType
              )
          );

      case "system" -> Set.of(

              "system",

              "application",

              "technology asset"
          )

          .contains(

              normalized(
                  actualAssetType
              )
          );

      case "business rule" -> Set.of(

              "business rule",

              "rule"
          )

          .contains(

              normalized(
                  actualAssetType
              )
          );

      case "data quality rule" -> Set.of(

              "data quality rule",

              "data quality metric",

              "rule"
          )

          .contains(

              normalized(
                  actualAssetType
              )
          );

      default -> normalized(expectedAssetType)

          .equals(

              normalized(
                  actualAssetType
              )
          );
    };
  }

  private boolean approved(
      JsonNode asset
  ) {

    String status = asset

        .path("status")

        .path("name")

        .asText("");

    return status.equalsIgnoreCase(
        "Approved"
    )

        || status.equalsIgnoreCase(
        "Accepted"
    );
  }

  private double overlapScore(

      Set<String> requestedTokens,

      String candidateText

  ) {

    Set<String> actualTokens = tokens(
        candidateText
    );

    if (requestedTokens.isEmpty()

        || actualTokens.isEmpty()) {

      return 0;
    }

    long overlap = requestedTokens

        .stream()

        .filter(actualTokens::contains)

        .count();

    return (double) overlap

        / requestedTokens.size();
  }

  private Set<String> tokens(
      String value
  ) {

    return List.of(

            normalized(value)

                .split("\\s+")
        )

        .stream()

        .filter(token ->
            token.length() > 2
        )

        .collect(
            Collectors.toSet()
        );
  }

  private String normalized(
      String value
  ) {

    if (value == null) {

      return "";
    }

    return value

        .toLowerCase(
            Locale.ROOT
        )

        .replaceAll(

            "[^a-z0-9]+",

            " "
        )

        .trim()

        .replaceAll(

            "\\s+",

            " "
        );
  }

  private String errorResult(
      String message
  ) {

    try {

      return objectMapper.writeValueAsString(

          Map.of(

              "status",

              "ERROR",

              "reason",

              message == null

                  ? "Semantic matching failed"

                  : message
          )
      );

    } catch (Exception exception) {

      throw new IllegalStateException(

          "Failed to serialize semantic matching error",

          exception
      );
    }
  }

  private record RankedAsset(

      JsonNode asset,

      double score

  ) {

  }

  public record SemanticMatchingRequest(

      String requestedName,

      String expectedAssetType,

      String relatedEntity,

      String businessDescription,

      List<Candidate> candidates

  ) {

  }

  public record Candidate(

      String assetId,

      String displayName,

      String fullName,

      String assetType,

      String domain,

      String approvalStatus,

      String definition

  ) {

  }

  public record MatchResult(

      String status,

      String matchedAssetId,

      String matchedAssetName,

      double confidence,

      String reason

  ) {

  }
}