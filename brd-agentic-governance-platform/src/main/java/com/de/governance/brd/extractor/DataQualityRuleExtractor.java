package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.DataQualityRule;
import com.de.governance.brd.model.ParsedDocument;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class DataQualityRuleExtractor {

  private final IdentifiedRequirementExtractor extractor;

  public DataQualityRuleExtractor(IdentifiedRequirementExtractor extractor) {
    this.extractor = extractor;
  }

  public List<DataQualityRule> extract(ParsedDocument document) {
    return extractor.extract(document, "DQ", "data quality rules", "data quality requirements")
        .stream().map(item -> new DataQualityRule(item.identifier(), item.title(),
            item.description(), null, null, null, item.evidence())).toList();
  }
}
