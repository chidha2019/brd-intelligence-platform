package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.BusinessRule;
import com.de.governance.brd.model.ParsedDocument;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class BusinessRuleExtractor {

  private final IdentifiedRequirementExtractor extractor;

  public BusinessRuleExtractor(IdentifiedRequirementExtractor extractor) {
    this.extractor = extractor;
  }

  public List<BusinessRule> extract(ParsedDocument document) {
    return extractor.extract(document, "BR", "business rules").stream()
        .map(item -> new BusinessRule(item.identifier(), item.title(), item.description(), null,
            item.evidence())).toList();
  }
}
