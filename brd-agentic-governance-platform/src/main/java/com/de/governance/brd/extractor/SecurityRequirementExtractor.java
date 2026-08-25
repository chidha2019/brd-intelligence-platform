package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.SecurityRequirement;
import com.de.governance.brd.model.ParsedDocument;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class SecurityRequirementExtractor {

  private final IdentifiedRequirementExtractor extractor;

  public SecurityRequirementExtractor(IdentifiedRequirementExtractor extractor) {
    this.extractor = extractor;
  }

  public List<SecurityRequirement> extract(ParsedDocument document) {
    return extractor.extract(document, "SEC", "security and privacy").stream()
        .map(item -> new SecurityRequirement(item.identifier(), item.title(), item.description(),
            item.evidence())).toList();
  }
}
