package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.ApprovalRequirement;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class ApprovalRequirementExtractor {

  private final EvidenceFactory evidenceFactory;

  public ApprovalRequirementExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<ApprovalRequirement> extract(ParsedDocument document) {
    List<ApprovalRequirement> result = new ArrayList<>();
    for (ParsedSection section : document.matchingSections("approval")) {
      if (!section.normalizedTitle().equals("approval")) {
        continue;
      }
      for (DocumentBlock row : section.tableRows()) {
        if (row.cells().isEmpty()) {
          continue;
        }
        result.add(new ApprovalRequirement(row.cells().getFirst(),
            row.cells().size() > 1 ? row.cells().get(1) : null,
            row.cells().size() > 2 ? row.cells().get(2) : null,
            evidenceFactory.from(section, row, "APPROVAL_TABLE")));
      }
    }
    return List.copyOf(result);
  }
}
