package com.de.governance.brd.model;

public record CollibraRelationship(String relationshipId, String direction,
                                   String relatedAssetId, String relatedAssetName,
                                   String relatedAssetType) {

}
