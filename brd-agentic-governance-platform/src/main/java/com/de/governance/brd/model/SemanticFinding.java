package com.de.governance.brd.model;

import java.util.List;

public record SemanticFinding(String findingId, FindingCategory category,
                              String sourceIdentifier, String sourceName, String parentEntity,
                              FindingStatus status, String severity, String matchedAssetId,
                              String matchedAssetName, String matchedAssetType,
                              String matchedDomain,
                              String matchedAssetStatus, Double confidence,
                              MatchStrategy matchStrategy,
                              String explanation, List<CandidateSummary> candidates,
                              List<String> recommendedActions, String brdEvidenceSection,
                              String brdEvidenceQuote) {

  public SemanticFinding {
    candidates = candidates == null ? List.of() : List.copyOf(candidates);
    recommendedActions = recommendedActions == null ? List.of() : List.copyOf(recommendedActions);
  }

  public record CandidateSummary(String assetId, String name, String domain,
                                 String status, double confidence, MatchStrategy strategy) {

  }
}
