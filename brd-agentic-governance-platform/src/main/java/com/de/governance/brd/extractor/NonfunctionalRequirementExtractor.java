package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.NonfunctionalRequirement;
import com.de.governance.brd.model.ParsedDocument;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class NonfunctionalRequirementExtractor {

  private final IdentifiedRequirementExtractor extractor;

  public NonfunctionalRequirementExtractor(IdentifiedRequirementExtractor extractor) {
    this.extractor = extractor;
  }

  public List<NonfunctionalRequirement> extract(ParsedDocument document) {
    return extractor.extract(document, "NFR", "nonfunctional requirements",
            "non functional requirements").stream()
        .map(item -> new NonfunctionalRequirement(item.identifier(), item.title(),
            item.description(), item.evidence())).toList();
  }
}
