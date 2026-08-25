package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.Scope;
import com.de.governance.brd.canonical.CanonicalBrd.ScopeItem;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

@Component
public class ScopeExtractor {

  private final EvidenceFactory evidenceFactory;

  public ScopeExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public Scope extract(ParsedDocument document) {
    List<ScopeItem> included = new ArrayList<>();
    List<ScopeItem> excluded = new ArrayList<>();
    for (ParsedSection section : document.matchingSections("scope")) {
      if (!section.normalizedTitle().equals("scope")) {
        continue;
      }
      boolean outOfScope = false;
      for (DocumentBlock block : section.blocks()) {
        if (block.type() == BlockType.SUBHEADING) {
          outOfScope = block.text().toLowerCase(Locale.ROOT).contains("out of scope");
          continue;
        }
        if (block.type() == BlockType.LIST_ITEM || block.type() == BlockType.PARAGRAPH) {
          ScopeItem item = new ScopeItem(block.text(),
              evidenceFactory.from(section, block, "SCOPE_SUBSECTION"));
          (outOfScope ? excluded : included).add(item);
        }
      }
    }
    return new Scope(List.copyOf(included), List.copyOf(excluded));
  }
}
