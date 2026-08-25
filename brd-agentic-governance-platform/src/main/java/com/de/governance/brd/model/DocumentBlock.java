package com.de.governance.brd.model;

import java.util.List;
import java.util.Objects;

public record DocumentBlock(
    BlockType type,
    String text,
    List<String> cells,
    int ordinal,
    String locator,
    String style,
    int headingLevel) {

  public DocumentBlock {
    Objects.requireNonNull(type, "Block type is required");
    Objects.requireNonNull(text, "Block text is required");
    cells = cells == null ? List.of() : List.copyOf(cells);
  }
}
