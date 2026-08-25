package com.de.governance.brd.model;

public record AssetMatch(CollibraAsset asset, double confidence,
                         MatchStrategy strategy, String matchedValue) {

}
