package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.BusinessAttribute;
import com.de.governance.brd.canonical.CanonicalBrd.BusinessEntity;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Preserves business attributes as attributes; never claims unverified CDE or physical types.
 */
@Component
public class BusinessEntityExtractor {

  private final EvidenceFactory evidenceFactory;

  public BusinessEntityExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public List<BusinessEntity> extract(ParsedDocument document) {
    List<BusinessEntity> result = new ArrayList<>();
    for (ParsedSection section : document.matchingSections("business entities and attributes")) {
      DocumentBlock heading = null;
      String description = null;
      List<BusinessAttribute> attributes = new ArrayList<>();
      for (DocumentBlock block : section.blocks()) {
        if (block.type() == BlockType.SUBHEADING) {
          add(result, section, heading, description, attributes);
          heading = block;
          description = null;
          attributes = new ArrayList<>();
        } else if (heading != null && isAttributeList(block.text())) {
          String payload = block.text().substring(block.text().indexOf(':') + 1).trim();
          if (payload.endsWith(".")) {
            payload = payload.substring(0, payload.length() - 1);
          }
          for (String raw : payload.split(",")) {
            String attribute = raw.trim();
            if (attribute.isBlank()) {
              continue;
            }
            String id = "ENTITY-%03d-ATTR-%03d".formatted(result.size() + 1, attributes.size() + 1);
            attributes.add(new BusinessAttribute(id, attribute, heading.text(), null, null, null,
                evidenceFactory.from(section, block, "ATTRIBUTE_LIST")));
          }
        } else if (heading != null && description == null && block.type() == BlockType.PARAGRAPH) {
          description = block.text();
        }
      }
      add(result, section, heading, description, attributes);
    }
    return List.copyOf(result);
  }

  private boolean isAttributeList(String text) {
    String lower = text.toLowerCase(Locale.ROOT);
    return (lower.startsWith("required business attributes:")
        || lower.startsWith("business attributes:") || lower.startsWith("attributes:"))
        && text.contains(":");
  }

  private void add(List<BusinessEntity> result, ParsedSection section, DocumentBlock heading,
      String description, List<BusinessAttribute> attributes) {
    if (heading == null) {
      return;
    }
    result.add(new BusinessEntity("ENTITY-%03d".formatted(result.size() + 1), heading.text(),
        description, List.copyOf(attributes),
        evidenceFactory.from(section, heading, "SUBHEADING")));
  }
}
