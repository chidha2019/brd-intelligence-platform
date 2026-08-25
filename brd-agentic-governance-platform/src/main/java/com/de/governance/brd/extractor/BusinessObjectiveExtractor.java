package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.BusinessObjective;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class BusinessObjectiveExtractor {

  private final EvidenceFactory evidenceFactory;

  public BusinessObjectiveExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<BusinessObjective> extract(ParsedDocument document) {
    List<BusinessObjective> result = new ArrayList<>();
    for (ParsedSection section : document.matchingSections("business objectives")) {
      for (DocumentBlock block : section.blocks()) {
        if (block.type() == BlockType.LIST_ITEM || block.type() == BlockType.PARAGRAPH) {
          result.add(new BusinessObjective("OBJ-%03d".formatted(result.size() + 1), block.text(),
              evidenceFactory.from(section, block, "SECTION_LIST")));
        }
      }
    }
    return List.copyOf(result);
  }
}
