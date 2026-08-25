package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.BusinessAttribute;
import com.de.governance.brd.canonical.CanonicalBrd.BusinessEntity;
import com.de.governance.brd.canonical.CanonicalBrd.BusinessTermCandidate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * These are search candidates, not approved Collibra glossary definitions.
 */
@Component
public class BusinessTermCandidateExtractor {

  public List<BusinessTermCandidate> extract(List<BusinessEntity> entities) {
    List<BusinessTermCandidate> result = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (BusinessEntity entity : entities) {
      add(result, seen, entity.name(), "BUSINESS_ENTITY", entity.name(), entity.evidence());
      for (BusinessAttribute attribute : entity.attributes()) {
        add(result, seen, attribute.name(), "BUSINESS_ATTRIBUTE", entity.name(),
            attribute.evidence());
      }
    }
    return List.copyOf(result);
  }

  private void add(List<BusinessTermCandidate> result, Set<String> seen, String name, String type,
      String entity, com.de.governance.brd.canonical.CanonicalBrd.Evidence evidence) {
    if (!seen.add(name.toLowerCase(Locale.ROOT))) {
      return;
    }
    result.add(new BusinessTermCandidate("TERM-%03d".formatted(result.size() + 1), name, type,
        entity, "UNVALIDATED", evidence));
  }
}
