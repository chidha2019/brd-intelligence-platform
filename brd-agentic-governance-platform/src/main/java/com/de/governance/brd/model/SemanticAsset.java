package com.de.governance.brd.model;

import java.time.Instant;
import java.util.List;

public record SemanticAsset(

    String assetId,

    String displayName,

    String assetType,

    String domain,

    String status,

    String definition,

    List<String> synonyms,

    List<AssetRelationship> relationships,

    Instant modifiedOn

) {

  public record AssetRelationship(

      String direction,

      String relatedAssetId,

      String relatedAssetName,

      String relatedAssetType

  ) {

  }
}