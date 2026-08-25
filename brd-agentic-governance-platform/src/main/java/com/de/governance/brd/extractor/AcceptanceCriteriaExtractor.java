package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.AcceptanceCriterion;
import com.de.governance.brd.model.ParsedDocument;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class AcceptanceCriteriaExtractor {

  private final IdentifiedRequirementExtractor extractor;

  public AcceptanceCriteriaExtractor(IdentifiedRequirementExtractor extractor) {
    this.extractor = extractor;
  }

  public List<AcceptanceCriterion> extract(ParsedDocument document) {
    return extractor.extract(document, "AC", "acceptance criteria").stream()
        .map(item -> new AcceptanceCriterion(item.identifier(), item.title(), item.description(),
            item.evidence())).toList();
  }
}
