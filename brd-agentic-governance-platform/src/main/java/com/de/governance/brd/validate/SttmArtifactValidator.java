package com.de.governance.brd.validate;

import com.de.governance.brd.model.SttmArtifact;
import org.springframework.stereotype.Component;

@Component
public class SttmArtifactValidator {

  public void validate(SttmArtifact artifact) {

    if (artifact == null) {

      throw new IllegalArgumentException("STTM artifact must not be null.");
    }

    if (artifact.mappings() == null) {

      throw new IllegalArgumentException("STTM artifact is missing the required 'mappings' array. "
          + "Verify that the agent response matches the " + "SttmArtifact JSON contract.");
    }

    if (artifact.mappings().isEmpty()) {

      throw new IllegalArgumentException("STTM artifact must contain at least one mapping.");
    }

    for (var mapping : artifact.mappings()) {

      if (mapping == null) {

        throw new IllegalArgumentException("STTM mappings cannot contain null entries.");
      }

      if (mapping.source() == null) {

        throw new IllegalArgumentException("STTM mapping is missing its source definition.");
      }

      if (mapping.target() == null) {

        throw new IllegalArgumentException("STTM mapping is missing its target definition.");
      }

      if (mapping.source().table() == null || mapping.source().table().isBlank()) {

        throw new IllegalArgumentException("STTM source table must be fully qualified.");
      }

      if (mapping.source().column() == null || mapping.source().column().isBlank()) {

        throw new IllegalArgumentException("STTM source column is required.");
      }

      if (mapping.target().table() == null || mapping.target().table().isBlank()) {

        throw new IllegalArgumentException("STTM target table must be fully qualified.");
      }

      if (mapping.target().column() == null || mapping.target().column().isBlank()) {

        throw new IllegalArgumentException("STTM target column is required.");
      }
    }
  }
}