package com.de.governance.brd.parser;

import com.de.governance.brd.config.BrdCanonicalProperties;
import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import com.de.governance.brd.model.ParsedDocument;
import com.de.governance.brd.model.ParsedSection;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class DocumentSectionParser {

  private final List<DocumentReader> readers;
  private final TextNormalizer normalizer;
  private final BrdCanonicalProperties properties;

  public DocumentSectionParser(List<DocumentReader> readers, TextNormalizer normalizer,
      BrdCanonicalProperties properties) {
    this.readers = readers;
    this.normalizer = normalizer;
    this.properties = properties;
  }

  public ParsedDocument parse(byte[] content, String filename) {
    if (content == null || content.length == 0) {
      throw new BrdException("EMPTY_DOCUMENT", HttpStatus.BAD_REQUEST, "The BRD file is empty");
    }
    if (content.length > properties.maxDocumentBytes()) {
      throw new BrdException("DOCUMENT_TOO_LARGE", HttpStatus.PAYLOAD_TOO_LARGE,
          "The BRD exceeds the configured maximum document size");
    }
    DocumentReader reader = readers.stream().filter(item -> item.supports(filename)).findFirst()
        .orElseThrow(() -> new BrdException("UNSUPPORTED_DOCUMENT_TYPE",
            HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Supported BRD formats: .docx, .pdf, .txt, .md"));
    DocumentReader.ReadResult read = reader.read(content, filename);
    List<ParsedSection> sections = new ArrayList<>();
    List<DocumentBlock> current = new ArrayList<>();
    String title = "Document Information";
    for (DocumentBlock block : read.blocks()) {
      if (block.type() == BlockType.HEADING) {
        append(sections, title, current);
        title = block.text();
        current = new ArrayList<>();
      } else {
        current.add(block);
      }
    }
    append(sections, title, current);
    if (sections.isEmpty()) {
      throw new BrdException("NO_EXTRACTABLE_CONTENT", HttpStatus.UNPROCESSABLE_ENTITY,
          "No readable document sections were found");
    }
    if (sections.size() > properties.maxSections()) {
      throw new BrdException("SECTION_LIMIT_EXCEEDED", HttpStatus.PAYLOAD_TOO_LARGE,
          "Document exceeds the configured maximum section count");
    }
    String fullText = read.blocks().stream().map(DocumentBlock::text)
        .collect(Collectors.joining("\n"));
    if (fullText.length() > properties.maxDocumentCharacters()) {
      throw new BrdException("DOCUMENT_TEXT_TOO_LARGE", HttpStatus.PAYLOAD_TOO_LARGE,
          "Extracted document text exceeds the configured character limit");
    }
    return new ParsedDocument(filename, read.mediaType(), fullText, sections,
        read.tableCount(), read.tableRowCount());
  }

  private void append(List<ParsedSection> sections, String title, List<DocumentBlock> blocks) {
    if (blocks.isEmpty()) {
      return;
    }
    int ordinal = sections.size() + 1;
    sections.add(new ParsedSection("SECTION-%03d".formatted(ordinal), title,
        normalizer.normalizeHeading(title), ordinal, List.copyOf(blocks)));
  }
}
