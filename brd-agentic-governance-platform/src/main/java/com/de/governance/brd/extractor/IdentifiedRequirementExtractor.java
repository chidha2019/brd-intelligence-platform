package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.Evidence;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class IdentifiedRequirementExtractor {

  private static final Pattern ANY_IDENTIFIER =
      Pattern.compile("^(?:FR|BR|DQ|SEC|NFR|AC)-\\d+\\s*[:\\-]\\s*.+$", Pattern.CASE_INSENSITIVE);
  private final EvidenceFactory evidenceFactory;

  public IdentifiedRequirementExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<IdentifiedItem> extract(ParsedDocument document, String family,
      String... sectionFragments) {
    Pattern identifier = Pattern.compile("^(" + Pattern.quote(family.toUpperCase(Locale.ROOT))
        + "-\\d+)\\s*[:\\-]\\s*(.+)$", Pattern.CASE_INSENSITIVE);
    List<IdentifiedItem> result = new ArrayList<>();
    for (ParsedSection section : document.matchingSections(sectionFragments)) {
      List<DocumentBlock> blocks = section.blocks();
      for (int index = 0; index < blocks.size(); index++) {
        DocumentBlock header = blocks.get(index);
        Matcher matcher = identifier.matcher(header.text());
        if (!matcher.matches()) {
          continue;
        }
        DocumentBlock description = null;
        if (index + 1 < blocks.size()) {
          DocumentBlock candidate = blocks.get(index + 1);
          if (candidate.type() != BlockType.SUBHEADING
              && !ANY_IDENTIFIER.matcher(candidate.text()).matches()) {
            description = candidate;
          }
        }
        Evidence evidence = evidenceFactory.fromPair(section, header, description,
            "IDENTIFIER_AND_DESCRIPTION");
        result.add(new IdentifiedItem(matcher.group(1).toUpperCase(Locale.ROOT),
            matcher.group(2).trim(), description == null ? null : description.text(), evidence));
      }
    }
    return List.copyOf(result);
  }

  public record IdentifiedItem(String identifier, String title, String description,
                               Evidence evidence) {

  }
}
