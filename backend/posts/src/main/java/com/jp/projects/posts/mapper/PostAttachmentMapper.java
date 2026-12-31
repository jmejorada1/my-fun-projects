package com.jp.projects.posts.mapper;

import com.jp.projects.posts.dto.attachment.AttachmentResponse;
import com.jp.projects.posts.entity.PostAttachment;
import com.jp.projects.posts.repository.PostAttachmentRepository.AttachmentMetadata;
import org.mapstruct.Mapper;

@Mapper(componentModel = "spring")
public interface PostAttachmentMapper {

    AttachmentResponse toResponse(AttachmentMetadata metadata);

    AttachmentResponse toResponse(PostAttachment attachment);
}
