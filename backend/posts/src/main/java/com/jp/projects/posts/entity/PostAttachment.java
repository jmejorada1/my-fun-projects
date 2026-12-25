package com.jp.projects.posts.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.SequenceGenerator;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

/**
 * A file attached to a post, stored exactly as uploaded. Listings use
 * {@link com.jp.projects.posts.repository.PostAttachmentRepository.AttachmentMetadata}, so only a
 * download loads {@code content}.
 */
@Entity
@Table(name = "post_attachment")
@Getter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@EntityListeners(AuditingEntityListener.class)
public class PostAttachment {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "post_attachment_id_seq")
    @SequenceGenerator(name = "post_attachment_id_seq", sequenceName = "post_attachment_id_seq", allocationSize = 50)
    @EqualsAndHashCode.Include
    private Long id;

    @Column(name = "post_id", nullable = false, updatable = false)
    private Long postId;

    @Column(name = "domain_id", nullable = false, updatable = false)
    private Long domainId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private Long userId;

    @Column(name = "original_filename", nullable = false, updatable = false)
    private String originalFilename;

    /** From the file's magic bytes, never from the client. */
    @Column(name = "content_type", nullable = false, updatable = false)
    private String contentType;

    @Column(name = "size_bytes", nullable = false, updatable = false)
    private Integer sizeBytes;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(nullable = false, updatable = false, length = 64)
    private String sha256;

    /** A plain byte[] maps to bytea; {@code @Lob} would make Hibernate use a large object (oid). */
    @Column(nullable = false, updatable = false)
    private byte[] content;

    @CreatedDate
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "deleted_at", insertable = false, updatable = false)
    private Instant deletedAt;
}
