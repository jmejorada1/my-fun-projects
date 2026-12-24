package com.jp.projects.posts.mapper;

import com.jp.projects.posts.dto.post.PostRevisionResponse;
import com.jp.projects.posts.entity.PostRevision;
import org.mapstruct.Mapper;

@Mapper(componentModel = "spring")
public interface PostRevisionMapper {

    PostRevisionResponse toResponse(PostRevision revision);
}
