package com.de.governance.brd.persistence;

import com.de.governance.brd.model.CanonicalizationResult;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Repository;

/**
 * Demo adapter. Replace with your existing transactional/versioned persistence implementation.
 */
@Repository
public class InMemoryCanonicalArtifactRepository implements CanonicalArtifactRepository {

  private final ConcurrentHashMap<UUID, CanonicalizationResult> artifacts =
      new ConcurrentHashMap<>();

  @Override
  public CanonicalizationResult save(CanonicalizationResult artifact) {
    artifacts.put(artifact.artifact().artifact().documentId(), artifact);
    return artifact;
  }

  @Override
  public Optional<CanonicalizationResult> findByDocumentId(UUID documentId) {
    return Optional.ofNullable(artifacts.get(documentId));
  }
}
