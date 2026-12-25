package com.jp.projects.posts.dto.attachment;

import java.time.Instant;

/** An attachment's metadata. The bytes come from {@code GET /attachments/{id}/content}. */
public record AttachmentResponse(
        Long id,
        Long postId,
        String originalFilename,
        String contentType,
        int sizeBytes,
        String sha256,
        Instant createdAt
) {}
