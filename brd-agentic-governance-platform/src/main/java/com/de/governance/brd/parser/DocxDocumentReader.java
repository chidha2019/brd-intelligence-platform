package com.de.governance.brd.parser;

import com.de.governance.brd.config.BrdCanonicalProperties;
import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.apache.poi.xwpf.usermodel.XWPFTableCell;
import org.apache.poi.xwpf.usermodel.XWPFTableRow;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class DocxDocumentReader implements DocumentReader {

  private static final Pattern NUMBERED_HEADING =
      Pattern.compile("^\\d+(?:\\.\\d+)*[.)]?\\s+[A-Za-z].{0,140}$");

  private final TextNormalizer normalizer;
  private final BrdCanonicalProperties properties;

  public DocxDocumentReader(TextNormalizer normalizer, BrdCanonicalProperties properties) {
    this.normalizer = normalizer;
    this.properties = properties;
  }

  @Override
  public boolean supports(String filename) {
    return filename != null && filename.toLowerCase(Locale.ROOT).endsWith(".docx");
  }

  @Override
  public ReadResult read(byte[] content, String filename) {
    requireZipSignature(content);
    List<DocumentBlock> blocks = new ArrayList<>();
    int tableCount = 0;
    int rowCount = 0;
    int paragraphCount = 0;

    try (XWPFDocument document = new XWPFDocument(new ByteArrayInputStream(content))) {
      for (IBodyElement bodyElement : document.getBodyElements()) {
        if (bodyElement instanceof XWPFParagraph paragraph) {
          paragraphCount++;
          String text = normalizer.normalizeText(paragraph.getText());
          if (text.isBlank()) {
            continue;
          }
          String style = paragraph.getStyle();
          int headingLevel = headingLevel(style, text);
          BlockType type = headingLevel == 1 ? BlockType.HEADING
              : headingLevel > 1 ? BlockType.SUBHEADING
                  : paragraph.getNumID() != null ? BlockType.LIST_ITEM : BlockType.PARAGRAPH;
          blocks.add(new DocumentBlock(type, text, List.of(), blocks.size() + 1,
              "paragraph:" + paragraphCount, style, headingLevel));
        } else if (bodyElement instanceof XWPFTable table) {
          tableCount++;
          int tableRow = 0;
          for (XWPFTableRow row : table.getRows()) {
            tableRow++;
            rowCount++;
            if (rowCount > properties.maxTableRows()) {
              throw new BrdException("TABLE_ROW_LIMIT_EXCEEDED", HttpStatus.PAYLOAD_TOO_LARGE,
                  "Document exceeds the configured maximum table row count");
            }
            List<String> cells = row.getTableCells().stream()
                .map(XWPFTableCell::getText).map(normalizer::normalizeText).toList();
            String text = String.join(" | ", cells);
            if (text.isBlank()) {
              continue;
            }
            BlockType type = tableRow == 1 ? BlockType.TABLE_HEADER : BlockType.TABLE_ROW;
            blocks.add(new DocumentBlock(type, text, cells, blocks.size() + 1,
                "table:" + tableCount + "/row:" + tableRow, null, 0));
          }
        }
      }
      return new ReadResult(
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          blocks, tableCount, rowCount);
    } catch (BrdException exception) {
      throw exception;
    } catch (IOException | RuntimeException exception) {
      throw new BrdException("INVALID_DOCX", HttpStatus.UNPROCESSABLE_ENTITY,
          "Unable to parse the supplied DOCX document: " + filename, exception);
    }
  }

  private int headingLevel(String style, String text) {
    if (style != null) {
      String normalized = style.replace(" ", "").toLowerCase(Locale.ROOT);
      if (normalized.startsWith("heading")) {
        try {
          return Integer.parseInt(normalized.substring("heading".length()));
        } catch (NumberFormatException ignored) { /* Fallback to numbered heading detection. */ }
      }
    }
    return NUMBERED_HEADING.matcher(text).matches() ? 1 : 0;
  }

  private void requireZipSignature(byte[] content) {
    if (content.length < 4 || content[0] != 'P' || content[1] != 'K') {
      throw new BrdException("INVALID_DOCX_SIGNATURE", HttpStatus.UNPROCESSABLE_ENTITY,
          "The .docx upload does not contain an Office Open XML ZIP signature");
    }
  }
}
