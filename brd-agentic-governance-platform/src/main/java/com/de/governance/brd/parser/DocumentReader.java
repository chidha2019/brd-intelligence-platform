package com.de.governance.brd.parser;

import com.de.governance.brd.model.DocumentBlock;
import java.util.List;

public interface DocumentReader {

  boolean supports(String filename);

  ReadResult read(byte[] content, String filename);

  record ReadResult(String mediaType, List<DocumentBlock> blocks,
                    int tableCount, int tableRowCount) {

    public ReadResult {
      blocks = blocks == null ? List.of() : List.copyOf(blocks);
    }
  }
}
