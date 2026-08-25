package com.de.governance.brd.extractor;

import com.de.governance.brd.canonical.CanonicalBrd.DocumentMetadata;
import com.de.governance.brd.canonical.CanonicalBrd.Evidence;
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
public class DocumentMetadataExtractor {

  private static final Pattern VERSION_STATUS =
      Pattern.compile("(?i)version\\s*:\\s*([^|]+)(?:\\|\\s*status\\s*:\\s*(.+))?");
  private final EvidenceFactory evidenceFactory;

  public DocumentMetadataExtractor(EvidenceFactory evidenceFactory) {
    this.evidenceFactory = evidenceFactory;
  }

  public DocumentMetadata extract(ParsedDocument document, String sourceHash) {
    ParsedSection section = document.section("document information")
        .orElse(document.sections().getFirst());
    String title = null;
    String documentReference = null;
    String businessUnit = null;
    String version = null;
    String status = null;
    String date = null;
    String owner = null;
    String platformScope = null;
    List<Evidence> evidence = new ArrayList<>();

    for (DocumentBlock block : section.blocks()) {
      String text = block.text();
      String lower = text.toLowerCase(Locale.ROOT);
      if (lower.startsWith("document id:")) {
        documentReference = afterColon(text);
        evidence.add(evidenceFactory.from(section, block, "LABEL_VALUE"));
      } else if (lower.startsWith("version:")) {
        Matcher matcher = VERSION_STATUS.matcher(text);
        if (matcher.find()) {
          version = matcher.group(1).trim();
          status = matcher.group(2) == null ? null : matcher.group(2).trim();
        }
        evidence.add(evidenceFactory.from(section, block, "LABEL_VALUE"));
      } else if (lower.startsWith("date:")) {
        date = afterColon(text);
        evidence.add(evidenceFactory.from(section, block, "LABEL_VALUE"));
      } else if (lower.startsWith("business owner:")) {
        owner = afterColon(text);
        evidence.add(evidenceFactory.from(section, block, "LABEL_VALUE"));
      } else if (lower.startsWith("platform scope:")) {
        platformScope = afterColon(text);
        evidence.add(evidenceFactory.from(section, block, "LABEL_VALUE"));
      } else if (lower.contains("business requirements document") && text.contains("|")) {
        businessUnit = text.substring(text.lastIndexOf('|') + 1).trim();
        evidence.add(evidenceFactory.from(section, block, "LABEL_VALUE"));
      } else if (title == null && looksLikeDocumentTitle(text)) {
        title = text;
        evidence.add(evidenceFactory.from(section, block, "TITLE"));
      }
    }
    return new DocumentMetadata(title, documentReference, title, businessUnit, version, status,
        date, owner, platformScope, document.filename(), document.mediaType(), sourceHash,
        List.copyOf(evidence));
  }

  private boolean looksLikeDocumentTitle(String text) {
    String lower = text.toLowerCase(Locale.ROOT);
    return !text.equals(text.toUpperCase(Locale.ROOT))
        && !lower.contains("business requirements document")
        && !text.contains(":") && text.length() >= 5;
  }

  private String afterColon(String text) {
    return text.substring(text.indexOf(':') + 1).trim();
  }
}
