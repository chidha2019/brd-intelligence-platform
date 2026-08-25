package com.de.governance.brd.model;


import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record SemanticCatalogSnapshot(UUID snapshotId, Instant loadedAt, List<String> domains,
                                      List<SemanticAsset> assets) {

  public int assetCount() {
    return assets == null ? 0 : assets.size();
  }
}