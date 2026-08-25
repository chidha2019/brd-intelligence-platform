package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.BusinessRequirement;
import com.de.governance.brd.model.ParsedDocument;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class BusinessRequirementExtractor {

  private final IdentifiedRequirementExtractor extractor;

  public BusinessRequirementExtractor(IdentifiedRequirementExtractor extractor) {
    this.extractor = extractor;
  }

  public List<BusinessRequirement> extract(ParsedDocument document) {
    return extractor.extract(document, "FR", "functional requirements", "business requirements")
        .stream().map(item -> new BusinessRequirement(item.identifier(), item.title(),
            item.description(), null, item.evidence())).toList();
  }
}
