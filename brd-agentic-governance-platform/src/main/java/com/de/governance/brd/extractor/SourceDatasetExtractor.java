package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.SourceDataset;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class SourceDatasetExtractor {

  private static final Pattern CATALOG =
      Pattern.compile("(?i)(?:observed\\s+source\\s+)?catalog\\s*:\\s*([A-Za-z][A-Za-z0-9_]*)");
  private static final Pattern SCHEMA =
      Pattern.compile("(?i)(?:observed\\s+source\\s+)?schema\\s*:\\s*([A-Za-z][A-Za-z0-9_]*)");
  private final EvidenceFactory evidenceFactory;

  public SourceDatasetExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<SourceDataset> extract(ParsedDocument document) {
    List<SourceDataset> result = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (ParsedSection section : document.matchingSections("source datasets")) {
      String catalog = capture(CATALOG, section.text());
      String schema = capture(SCHEMA, section.text());
      for (DocumentBlock row : section.tableRows()) {
        if (row.cells().isEmpty()) {
          continue;
        }
        String table = row.cells().getFirst().trim();
        if (table.isBlank() || !seen.add(table.toLowerCase(Locale.ROOT))) {
          continue;
        }
        String qualified =
            catalog != null && schema != null ? catalog + "." + schema + "." + table : null;
        result.add(new SourceDataset("DATASET-%03d".formatted(result.size() + 1), catalog, schema,
            table, qualified, row.cells().size() > 1 ? row.cells().get(1) : null,
            row.cells().size() > 2 ? row.cells().get(2) : null,
            evidenceFactory.from(section, row, "TABLE_ROW")));
      }
    }
    return List.copyOf(result);
  }

  private String capture(Pattern pattern, String text) {
    Matcher matcher = pattern.matcher(text);
    return matcher.find() ? matcher.group(1) : null;
  }
}
