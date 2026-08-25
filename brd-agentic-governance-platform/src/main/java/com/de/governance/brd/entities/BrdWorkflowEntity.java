package com.de.governance.brd.entities;

import com.de.governance.brd.enums.BrdWorkflowStatus;
import com.fasterxml.jackson.databind.JsonNode;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.UUID;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "brd_workflow")
public class BrdWorkflowEntity {

  @Id
  @Column(name = "workflow_id", nullable = false, updatable = false)
  private UUID workflowId;

  @Column(name = "document_id", nullable = false, unique = true, updatable = false)
  private UUID documentId;

  @Column(name = "file_name", nullable = false, length = 500)
  private String fileName;

  @JdbcTypeCode(SqlTypes.JSON)
  @Column(name = "canonical_json", nullable = false, columnDefinition = "jsonb")
  private JsonNode canonicalJson;

  @JdbcTypeCode(SqlTypes.JSON)
  @Column(name = "validation_json", columnDefinition = "jsonb")
  private JsonNode validationJson;

  @JdbcTypeCode(SqlTypes.JSON)
  @Column(name = "sttm_json", columnDefinition = "jsonb")
  private JsonNode sttmJson;

  @JdbcTypeCode(SqlTypes.JSON)
  @Column(name = "lineage_json", columnDefinition = "jsonb")
  private JsonNode lineageJson;

  @Enumerated(EnumType.STRING)
  @Column(name = "status", nullable = false, length = 50)
  private BrdWorkflowStatus status;

  @Column(name = "approved_by")
  private String approvedBy;

  @Column(name = "approved_at")
  private Instant approvedAt;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version
  @Column(name = "row_version", nullable = false)
  private Long rowVersion;

  @PrePersist
  public void onCreate() {
    Instant now = Instant.now();
    if (createdAt == null) {
      createdAt = now;
    }
    updatedAt = now;
  }

  @PreUpdate
  public void onUpdate() {
    updatedAt = Instant.now();
  }
}