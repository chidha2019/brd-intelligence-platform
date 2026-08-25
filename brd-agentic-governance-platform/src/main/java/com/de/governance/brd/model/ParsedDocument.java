package com.de.governance.brd.model;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

public record ParsedDocument(
    String filename,
    String mediaType,
    String fullText,
    List<ParsedSection> sections,
    int tableCount,
    int tableRowCount) {

  public ParsedDocument {
    sections = sections == null ? List.of() : List.copyOf(sections);
  }

  public Optional<ParsedSection> section(String title) {
    String expected = title.toLowerCase(Locale.ROOT).trim();
    return sections.stream()
        .filter(section -> section.normalizedTitle().equals(expected))
        .findFirst();
  }

  public List<ParsedSection> matchingSections(String... titleFragments) {
    return sections.stream()
        .filter(section -> {
          for (String fragment : titleFragments) {
            if (section.normalizedTitle().contains(fragment.toLowerCase(Locale.ROOT))) {
              return true;
            }
          }
          return false;
        })
        .toList();
  }
}
