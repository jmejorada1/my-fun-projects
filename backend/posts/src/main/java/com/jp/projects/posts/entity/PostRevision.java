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
import java.util.Map;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

/** An earlier version of a post, copied before an edit replaced it. Never updated. */
@Entity
@Table(name = "post_revision")
@Getter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@EntityListeners(AuditingEntityListener.class)
public class PostRevision {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "post_revision_id_seq")
    @SequenceGenerator(name = "post_revision_id_seq", sequenceName = "post_revision_id_seq", allocationSize = 50)
    @EqualsAndHashCode.Include
    private Long id;

    @Column(name = "post_id", nullable = false, updatable = false)
    private Long postId;

    @Column(name = "domain_id", nullable = false, updatable = false)
    private Long domainId;

    @Column(name = "revision_number", nullable = false, updatable = false)
    private Integer revisionNumber;

    @Column(name = "body_text", nullable = false, updatable = false)
    private String bodyText;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(updatable = false)
    private Map<String, Object> data;

    /** When this version became current: the post's {@code updatedAt} before the edit. */
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    /** The row is written by the edit that replaces this version, so its creation time is that moment. */
    @CreatedDate
    @Column(name = "superseded_at", nullable = false, updatable = false)
    private Instant supersededAt;
}
