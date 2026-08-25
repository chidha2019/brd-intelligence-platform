package com.de.governance.brd.parser;

import com.de.governance.brd.error.BrdException;
import com.de.governance.brd.model.BlockType;
import com.de.governance.brd.model.DocumentBlock;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class PlainTextDocumentReader implements DocumentReader {

  private static final Pattern HEADING =
      Pattern.compile("^(?:#{1,2}\\s+|\\d+(?:\\.\\d+)*[.)]?\\s+)[A-Za-z].{0,140}$");
  private final TextNormalizer normalizer;

  public PlainTextDocumentReader(TextNormalizer normalizer) {
    this.normalizer = normalizer;
  }

  @Override
  public boolean supports(String filename) {
    if (filename == null) {
      return false;
    }
    String lower = filename.toLowerCase(Locale.ROOT);
    return lower.endsWith(".txt") || lower.endsWith(".md");
  }

  @Override
  public ReadResult read(byte[] content, String filename) {
    try {
      String decoded = StandardCharsets.UTF_8.newDecoder()
          .onMalformedInput(CodingErrorAction.REPORT)
          .onUnmappableCharacter(CodingErrorAction.REPORT)
          .decode(ByteBuffer.wrap(content)).toString();
      List<DocumentBlock> blocks = new ArrayList<>();
      int line = 0;
      for (String raw : decoded.split("\\R")) {
        line++;
        String text = normalizer.normalizeText(raw);
        if (text.isBlank()) {
          continue;
        }
        boolean heading = HEADING.matcher(text).matches();
        if (text.startsWith("#")) {
          text = text.replaceFirst("^#+\\s*", "");
        }
        blocks.add(new DocumentBlock(heading ? BlockType.HEADING : BlockType.PARAGRAPH,
            text, List.of(), blocks.size() + 1, "line:" + line, null, heading ? 1 : 0));
      }
      return new ReadResult("text/plain", blocks, 0, 0);
    } catch (CharacterCodingException exception) {
      throw new BrdException("INVALID_TEXT_ENCODING", HttpStatus.UNPROCESSABLE_ENTITY,
          "Text documents must use valid UTF-8 encoding", exception);
    }
  }
}
