package com.de.governance.brd.repositories;

import com.de.governance.brd.entities.BrdWorkflowEntity;
import com.de.governance.brd.enums.BrdWorkflowStatus;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public interface BrdWorkflowRepository extends JpaRepository<BrdWorkflowEntity, UUID> {

  Optional<BrdWorkflowEntity> findByDocumentId(UUID documentId);

  boolean existsByDocumentId(UUID documentId);

  Optional<BrdWorkflowEntity> findFirstByFileNameIgnoreCaseOrderByCreatedAtDesc(String fileName);

  List<BrdWorkflowEntity> findAllByOrderByUpdatedAtDesc();

  /**
   * Atomically transition the workflow into validation.
   * <p>
   * Reset any old approval, validation, or STTM artifact before starting a fresh validation.
   */
  @Transactional
  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query("""
      UPDATE BrdWorkflowEntity workflow
      
      SET
      
          workflow.status = :runningStatus,
      
          workflow.validationJson = NULL,
      
          workflow.sttmJson = NULL,
      
          workflow.lineageJson = NULL,
      
          workflow.approvedBy = NULL,
      
          workflow.approvedAt = NULL,
      
          workflow.updatedAt = :updatedAt,
      
          workflow.rowVersion = workflow.rowVersion + 1
      
      WHERE workflow.documentId = :documentId
      
      AND workflow.status IN :allowedStatuses
      """)
  int startValidation(@Param("documentId") UUID documentId,
      @Param("runningStatus") BrdWorkflowStatus runningStatus,
      @Param("allowedStatuses") Collection<BrdWorkflowStatus> allowedStatuses,
      @Param("updatedAt") Instant updatedAt);

  /**
   * Atomically approve completed validation results.
   */
  @Transactional
  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query("""
      UPDATE BrdWorkflowEntity workflow
      
      SET
      
          workflow.status = :approvedStatus,
      
          workflow.approvedBy = :approvedBy,
      
          workflow.approvedAt = :approvedAt,
      
          workflow.updatedAt = :approvedAt,
      
          workflow.rowVersion = workflow.rowVersion + 1
      
      WHERE workflow.documentId = :documentId
      
      AND workflow.status = :expectedStatus
      
      AND workflow.validationJson IS NOT NULL
      """)
  int approveValidation(@Param("documentId") UUID documentId,
      @Param("expectedStatus") BrdWorkflowStatus expectedStatus,
      @Param("approvedStatus") BrdWorkflowStatus approvedStatus,
      @Param("approvedBy") String approvedBy, @Param("approvedAt") Instant approvedAt);

  /**
   * Atomically start STTM generation after approval.
   */
  @Transactional
  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query("""
      UPDATE BrdWorkflowEntity workflow
      
      SET
      
          workflow.status = :runningStatus,
      
          workflow.updatedAt = :updatedAt,
      
          workflow.rowVersion = workflow.rowVersion + 1
      
      WHERE workflow.documentId = :documentId
      
      AND workflow.status IN :allowedStatuses
      
      AND workflow.approvedAt IS NOT NULL
      
      AND workflow.validationJson IS NOT NULL
      """)
  int startSttmGeneration(@Param("documentId") UUID documentId,
      @Param("runningStatus") BrdWorkflowStatus runningStatus,
      @Param("allowedStatuses") Collection<BrdWorkflowStatus> allowedStatuses,
      @Param("updatedAt") Instant updatedAt);

  /**
   * Mark a running stage as failed without overwriting an unrelated workflow state.
   */
  @Transactional
  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query("""
      UPDATE BrdWorkflowEntity workflow
      
      SET
      
          workflow.status = :failedStatus,
      
          workflow.updatedAt = :updatedAt,
      
          workflow.rowVersion = workflow.rowVersion + 1
      
      WHERE workflow.documentId = :documentId
      
      AND workflow.status = :expectedStatus
      """)
  int markFailed(@Param("documentId") UUID documentId,
      @Param("expectedStatus") BrdWorkflowStatus expectedStatus,
      @Param("failedStatus") BrdWorkflowStatus failedStatus, @Param("updatedAt") Instant updatedAt);
}