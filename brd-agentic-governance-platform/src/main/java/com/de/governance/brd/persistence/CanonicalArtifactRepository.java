package com.de.governance.brd.persistence;

import com.de.governance.brd.model.CanonicalizationResult;
import java.util.Optional;
import java.util.UUID;

public interface CanonicalArtifactRepository {

  CanonicalizationResult save(CanonicalizationResult artifact);

  Optional<CanonicalizationResult> findByDocumentId(UUID documentId);
}
