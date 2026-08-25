package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.GovernanceRequirement;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class GovernanceRequirementExtractor {

  private final EvidenceFactory evidenceFactory;

  public GovernanceRequirementExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<GovernanceRequirement> extract(ParsedDocument document) {
    List<GovernanceRequirement> result = new ArrayList<>();
    for (ParsedSection section : document.matchingSections("data governance",
        "collibra semantics")) {
      for (DocumentBlock block : section.blocks()) {
        if (block.type() == BlockType.PARAGRAPH || block.type() == BlockType.LIST_ITEM) {
          result.add(
              new GovernanceRequirement("GOV-%03d".formatted(result.size() + 1), block.text(),
                  evidenceFactory.from(section, block, "GOVERNANCE_SECTION")));
        }
      }
    }
    return List.copyOf(result);
  }
}
