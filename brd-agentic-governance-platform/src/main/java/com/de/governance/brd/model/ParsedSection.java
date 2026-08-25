package com.de.governance.brd.model;

import java.util.List;
import java.util.stream.Collectors;

public record ParsedSection(
    String sectionId,
    String title,
    String normalizedTitle,
    int ordinal,
    List<DocumentBlock> blocks) {

  public ParsedSection {
    blocks = blocks == null ? List.of() : List.copyOf(blocks);
  }

  public String text() {
    return blocks.stream().map(DocumentBlock::text).collect(Collectors.joining("\n"));
  }

  public List<DocumentBlock> paragraphs() {
    return blocks.stream()
        .filter(block -> block.type() == BlockType.PARAGRAPH
            || block.type() == BlockType.LIST_ITEM
            || block.type() == BlockType.SUBHEADING)
        .toList();
  }

  public List<DocumentBlock> tableRows() {
    return blocks.stream().filter(block -> block.type() == BlockType.TABLE_ROW).toList();
  }
}
