package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.SourceSystem;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.stereotype.Component;

@Component
public class SourceSystemExtractor {

  private final EvidenceFactory evidenceFactory;

  public SourceSystemExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<SourceSystem> extract(ParsedDocument document) {
    List<SourceSystem> result = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (ParsedSection section : document.matchingSections("source systems")) {
      for (DocumentBlock row : section.tableRows()) {
        if (row.cells().isEmpty()) {
          continue;
        }
        String name = row.cells().getFirst().trim();
        if (name.isBlank() || !seen.add(name.toLowerCase(Locale.ROOT))) {
          continue;
        }
        String description = row.cells().size() > 1 ? row.cells().get(1) : null;
        result.add(new SourceSystem("SYS-%03d".formatted(result.size() + 1), name, description,
            evidenceFactory.from(section, row, "TABLE_ROW")));
      }
    }
    return List.copyOf(result);
  }
}
