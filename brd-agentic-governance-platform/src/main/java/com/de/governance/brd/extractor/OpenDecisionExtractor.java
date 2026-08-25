package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.OpenDecision;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class OpenDecisionExtractor {

  private final EvidenceFactory evidenceFactory;

  public OpenDecisionExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<OpenDecision> extract(ParsedDocument document) {
    List<OpenDecision> result = new ArrayList<>();
    for (ParsedSection section : document.matchingSections("open decisions", "steward actions")) {
      for (DocumentBlock block : section.blocks()) {
        if (block.type() == BlockType.LIST_ITEM || block.type() == BlockType.PARAGRAPH) {
          result.add(new OpenDecision("DECISION-%03d".formatted(result.size() + 1), block.text(),
              evidenceFactory.from(section, block, "DECISION_LIST")));
        }
      }
    }
    return List.copyOf(result);
  }
}
