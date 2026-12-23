package com.jp.projects.posts.dto.post;

import com.jp.projects.posts.validation.PostDataSize;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.Map;

/** {@code data} replaces the post's whole {@code data}; {@code null} or absent keeps it. */
public record PostUpdateRequest(
        @NotNull Long userId,          // see the ownership caveat in architecture.md §5
        @NotBlank String bodyText,
        @PostDataSize Map<String, Object> data
) {}
