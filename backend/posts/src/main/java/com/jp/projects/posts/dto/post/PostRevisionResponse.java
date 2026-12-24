package com.jp.projects.posts.dto.post;

import java.time.Instant;
import java.util.Map;

/** An earlier version of a post: current from {@code createdAt} until an edit at {@code supersededAt}. */
public record PostRevisionResponse(
        Long id,
        Long postId,
        int revisionNumber,
        String bodyText,
        Map<String, Object> data,
        Instant createdAt,
        Instant supersededAt
) {}
