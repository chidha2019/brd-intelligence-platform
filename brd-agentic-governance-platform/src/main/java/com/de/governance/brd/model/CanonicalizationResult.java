package com.de.governance.brd.model;

import com.de.governance.brd.canonical.CanonicalBrd;
import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_DEFAULT)
public record CanonicalizationResult(String status, String seal, long durationMillis,
                                     CanonicalBrd artifact, boolean reused) {

  public CanonicalizationResult(String status, String seal, long durationMillis,
      CanonicalBrd artifact) {
    this(status, seal, durationMillis, artifact, false);
  }

  public boolean sealed() {
    return "SEALED".equals(status);
  }
}
