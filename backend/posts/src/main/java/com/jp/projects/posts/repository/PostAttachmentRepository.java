package com.jp.projects.posts.repository;

import com.jp.projects.posts.entity.PostAttachment;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Every query skips deleted attachments and attachments of deleted posts. Only
 * {@link #findContent} loads the bytes.
 */
public interface PostAttachmentRepository extends JpaRepository<PostAttachment, Long> {

    String METADATA = "SELECT a.id AS id, a.postId AS postId, a.userId AS userId, "
            + "a.originalFilename AS originalFilename, a.contentType AS contentType, a.sizeBytes AS sizeBytes, "
            + "a.sha256 AS sha256, a.createdAt AS createdAt ";
    String ACTIVE = "FROM PostAttachment a, Post p WHERE p.id = a.postId AND p.deletedAt IS NULL "
            + "AND a.deletedAt IS NULL AND a.domainId = :domainId ";

    @Query(METADATA + ACTIVE + "AND a.postId = :postId ORDER BY a.createdAt, a.id")
    List<AttachmentMetadata> findMetadataByPost(@Param("postId") Long postId, @Param("domainId") Long domainId);

    @Query(value = METADATA + ACTIVE + "AND a.userId = :userId ORDER BY a.id",
            countQuery = "SELECT COUNT(a) " + ACTIVE + "AND a.userId = :userId")
    Page<AttachmentMetadata> findMetadataByUser(@Param("userId") Long userId, @Param("domainId") Long domainId,
                                                Pageable pageable);

    @Query(METADATA + ACTIVE + "AND a.id = :id")
    Optional<AttachmentMetadata> findMetadata(@Param("id") Long id, @Param("domainId") Long domainId);

    @Query("SELECT a " + ACTIVE + "AND a.id = :id")
    Optional<PostAttachment> findContent(@Param("id") Long id, @Param("domainId") Long domainId);

    long countByPostIdAndDomainIdAndDeletedAtIsNull(Long postId, Long domainId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE PostAttachment a SET a.deletedAt = CURRENT_TIMESTAMP WHERE a.id = :id AND a.deletedAt IS NULL")
    void softDelete(@Param("id") Long id);

    interface AttachmentMetadata {
        Long getId();

        Long getPostId();

        Long getUserId();

        String getOriginalFilename();

        String getContentType();

        Integer getSizeBytes();

        String getSha256();

        Instant getCreatedAt();
    }
}
