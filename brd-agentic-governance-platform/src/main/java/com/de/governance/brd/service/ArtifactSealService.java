package com.de.governance.brd.service;

import com.de.governance.brd.canonical.CanonicalBrd;
import com.de.governance.brd.error.BrdException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.MapperFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class ArtifactSealService {

  private final ObjectMapper canonicalMapper;

  @SuppressWarnings("deprecation")
  public ArtifactSealService(ObjectMapper mapper) {
    this.canonicalMapper = mapper.copy();
    this.canonicalMapper.configure(MapperFeature.SORT_PROPERTIES_ALPHABETICALLY, true);
    this.canonicalMapper.configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true);
  }

  public String sourceHash(byte[] content) {
    return sha256(content);
  }

  public String seal(CanonicalBrd canonical) {
    try {
      return sha256(canonicalMapper.writeValueAsBytes(canonical));
    } catch (JsonProcessingException exception) {
      throw new BrdException("CANONICAL_SERIALIZATION_FAILED", HttpStatus.INTERNAL_SERVER_ERROR,
          "Unable to serialize the canonical artifact for SHA-256 sealing", exception);
    }
  }

  private String sha256(byte[] content) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
    } catch (NoSuchAlgorithmException exception) {
      throw new BrdException("SHA256_UNAVAILABLE", HttpStatus.INTERNAL_SERVER_ERROR,
          "SHA-256 hashing is not available", exception);
    }
  }
}
