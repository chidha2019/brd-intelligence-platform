package com.de.governance.brd.model;

import java.util.List;

public record CollibraAsset(String id, String displayName, String fullName, String assetType,
                            String assetTypePublicId, String domainId, String domainName,
                            String communityName,
                            String status, String definition, List<String> synonyms,
                            List<CollibraRelationship> relationships) {

  public CollibraAsset {
    synonyms = synonyms == null ? List.of() : List.copyOf(synonyms);
    relationships = relationships == null ? List.of() : List.copyOf(relationships);
  }
}
