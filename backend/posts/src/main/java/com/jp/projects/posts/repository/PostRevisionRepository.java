package com.jp.projects.posts.repository;

import com.jp.projects.posts.entity.PostRevision;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PostRevisionRepository extends JpaRepository<PostRevision, Long> {

    List<PostRevision> findByPostIdAndDomainIdOrderByRevisionNumberDesc(Long postId, Long domainId);
}
