package com.de.governance.brd.model;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record DomainSnapshot(UUID snapshotId, Instant capturedAt,
                             List<CollibraAsset> glossaryAssets,
                             List<CollibraAsset> sourceSystemAssets,
                             List<CollibraAsset> businessRuleAssets,
                             List<CollibraAsset> dataQualityRuleAssets,
                             List<String> searchedDomains, List<String> warnings, String mode) {

  public DomainSnapshot {
    glossaryAssets = safe(glossaryAssets);
    sourceSystemAssets = safe(sourceSystemAssets);
    businessRuleAssets = safe(businessRuleAssets);
    dataQualityRuleAssets = safe(dataQualityRuleAssets);
    searchedDomains = searchedDomains == null ? List.of() : List.copyOf(searchedDomains);
    warnings = warnings == null ? List.of() : List.copyOf(warnings);
  }

  private static List<CollibraAsset> safe(List<CollibraAsset> value) {
    return value == null ? List.of() : List.copyOf(value);
  }

  public List<CollibraAsset> assets(AssetCategory category) {
    return switch (category) {
      case GLOSSARY -> glossaryAssets;
      case SOURCE_SYSTEM -> sourceSystemAssets;
      case BUSINESS_RULE -> businessRuleAssets;
      case DATA_QUALITY_RULE -> dataQualityRuleAssets;
    };
  }

  public int totalAssets() {
    return glossaryAssets.size() + sourceSystemAssets.size()
        + businessRuleAssets.size() + dataQualityRuleAssets.size();
  }
}
