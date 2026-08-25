package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.Evidence;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedSection;
import org.springframework.stereotype.Component;

@Component
public class EvidenceFactory {

  public Evidence from(ParsedSection section, DocumentBlock block, String method) {
    return new Evidence(section.sectionId(), section.title(), block.locator(), block.text(),
        method);
  }

  public Evidence fromPair(ParsedSection section, DocumentBlock first, DocumentBlock second,
      String method) {
    if (second == null) {
      return from(section, first, method);
    }
    return new Evidence(section.sectionId(), section.title(),
        first.locator() + ".." + second.locator(), first.text() + " " + second.text(), method);
  }
}
