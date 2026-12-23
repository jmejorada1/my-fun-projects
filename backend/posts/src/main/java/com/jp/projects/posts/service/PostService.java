package com.jp.projects.posts.service;

import com.jp.projects.posts.dto.post.PostCreateRequest;
import com.jp.projects.posts.dto.post.PostCreateResponse;
import com.jp.projects.posts.dto.post.PostResponse;
import com.jp.projects.posts.dto.post.PostRevisionResponse;
import com.jp.projects.posts.dto.post.PostUpdateRequest;
import com.jp.projects.posts.dto.post.ReplyCreateRequest;
import com.jp.projects.posts.dto.post.TopLevelPostCreateRequest;
import com.jp.projects.posts.dto.postflag.PostFlagCreateRequest;
import com.jp.projects.posts.dto.postflag.PostFlagResponse;
import com.jp.projects.posts.entity.AppUser;
import com.jp.projects.posts.entity.Post;
import com.jp.projects.posts.entity.PostRevision;
import com.jp.projects.posts.entity.Resource;
import com.jp.projects.posts.exception.ForbiddenOperationException;
import com.jp.projects.posts.exception.InvalidRequestException;
import com.jp.projects.posts.exception.NotFoundException;
import com.jp.projects.posts.mapper.PostFlagMapper;
import com.jp.projects.posts.mapper.PostMapper;
import com.jp.projects.posts.mapper.PostRevisionMapper;
import com.jp.projects.posts.repository.AppUserRepository;
import com.jp.projects.posts.repository.PostFlagRepository;
import com.jp.projects.posts.repository.PostRepository;
import com.jp.projects.posts.repository.PostRevisionRepository;
import com.jp.projects.posts.repository.ResourceRepository;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class PostService {

    private final PostRepository postRepository;
    private final ResourceRepository resourceRepository;
    private final AppUserRepository appUserRepository;
    private final PostFlagService postFlagService;
    private final PostFlagRepository postFlagRepository;
    private final PostMapper postMapper;
    private final PostFlagMapper postFlagMapper;
    private final PostRevisionRepository postRevisionRepository;
    private final PostRevisionMapper postRevisionMapper;

    /**
     * Creates a reply when {@code parentPostId} is set, taking the parent's resource and ignoring
     * {@code resourceId}. A {@code postTypeId} and score add a flag in the same transaction.
     */
    @Transactional
    public PostCreateResponse createPost(PostCreateRequest request, DomainRef domain) {
        if ((request.postTypeId() == null) != (request.score() == null)) {
            throw new InvalidRequestException("postTypeId and score must be provided together");
        }
        Long domainId = domain.id();

        AppUser author = appUserRepository.findByDomainIdAndUsername(domainId, request.username())
                .orElseThrow(() -> new NotFoundException(
                        "AppUser with username '" + request.username() + "' not found"));

        Long effectiveResourceId;
        if (request.parentPostId() != null) {
            Post parent = getActive(request.parentPostId(), domainId);
            effectiveResourceId = parent.getResourceId();
        } else {
            resourceRepository.findByIdAndDomainIdAndDeletedAtIsNull(request.resourceId(), domainId)
                    .orElseThrow(() -> NotFoundException.of("Resource", request.resourceId()));
            effectiveResourceId = request.resourceId();
        }

        Post post = Post.builder()
                .domainId(domainId)
                .resourceId(effectiveResourceId)
                .parentPostId(request.parentPostId())
                .userId(author.getId())
                .user(author)
                .bodyText(request.bodyText())
                .data(request.data())
                .build();
        post = postRepository.save(post);

        // Map before flagging: the flag upsert clears the persistence context, detaching `post`.
        PostResponse postResponse = postMapper.toResponse(post);

        PostFlagResponse flag = null;
        if (request.postTypeId() != null) {
            flag = postFlagService.addOrUpdateFlag(post.getId(),
                    new PostFlagCreateRequest(author.getId(), request.postTypeId(), request.score()), domain);
        }

        return new PostCreateResponse(postResponse, flag);
    }

    @Transactional
    public PostResponse createTopLevelPost(Long resourceId, TopLevelPostCreateRequest request, DomainRef domain) {
        Long domainId = domain.id();
        resourceRepository.findByIdAndDomainIdAndDeletedAtIsNull(resourceId, domainId)
                .orElseThrow(() -> NotFoundException.of("Resource", resourceId));
        AppUser author = requireUserInDomain(request.userId(), domainId);

        Post post = Post.builder()
                .domainId(domainId)
                .resourceId(resourceId)
                .parentPostId(null)
                .userId(request.userId())
                .user(author)
                .bodyText(request.bodyText())
                .data(request.data())
                .build();
        return postMapper.toResponse(postRepository.save(post));
    }

    @Transactional
    public PostResponse createReply(Long parentPostId, ReplyCreateRequest request, DomainRef domain) {
        Long domainId = domain.id();
        Post parent = getActive(parentPostId, domainId);
        AppUser author = requireUserInDomain(request.userId(), domainId);

        // Replies take the parent's resource (design-spec.md §2).
        Post reply = Post.builder()
                .domainId(domainId)
                .resourceId(parent.getResourceId())
                .parentPostId(parentPostId)
                .userId(request.userId())
                .user(author)
                .bodyText(request.bodyText())
                .data(request.data())
                .build();
        return postMapper.toResponse(postRepository.save(reply));
    }

    public PostResponse get(Long postId, DomainRef domain) {
        return postMapper.toResponse(getActive(postId, domain.id()));
    }

    public Page<PostResponse> listTopLevel(Long resourceId, DomainRef domain, Pageable pageable) {
        Long domainId = domain.id();
        resourceRepository.findByIdAndDomainIdAndDeletedAtIsNull(resourceId, domainId)
                .orElseThrow(() -> NotFoundException.of("Resource", resourceId));
        return toResponsePage(postRepository
                .findByDomainIdAndResourceIdAndParentPostIdIsNullAndDeletedAtIsNull(domainId, resourceId, pageable),
                domainId);
    }

    public Page<PostResponse> listReplies(Long parentPostId, DomainRef domain, Pageable pageable) {
        Long domainId = domain.id();
        getActive(parentPostId, domainId);
        return toResponsePage(postRepository
                .findByDomainIdAndParentPostIdAndDeletedAtIsNull(domainId, parentPostId, pageable), domainId);
    }

    public Page<PostResponse> listByUser(Long userId, DomainRef domain, Pageable pageable) {
        Long domainId = domain.id();
        requireUserInDomain(userId, domainId);
        return toResponsePage(postRepository
                .findByDomainIdAndUserIdAndDeletedAtIsNull(domainId, userId, pageable), domainId);
    }

    /**
     * Adds flags, reply count and resource title with one query each, not one per row. Single-post
     * responses leave them unset.
     */
    private Page<PostResponse> toResponsePage(Page<Post> posts, Long domainId) {
        List<Long> postIds = posts.getContent().stream().map(Post::getId).toList();
        Map<Long, List<PostFlagResponse>> flagsByPostId = postIds.isEmpty()
                ? Map.of()
                : postFlagRepository.findByPostIdInAndDeletedAtIsNull(postIds).stream()
                        .map(postFlagMapper::toResponse)
                        .collect(Collectors.groupingBy(PostFlagResponse::postId));
        Map<Long, Long> replyCountByPostId = postIds.isEmpty()
                ? Map.of()
                : postRepository.countActiveRepliesByParentPostIdIn(postIds).stream()
                        .collect(Collectors.toMap(PostRepository.ReplyCount::getParentPostId,
                                PostRepository.ReplyCount::getReplyCount));
        List<Long> resourceIds = posts.getContent().stream().map(Post::getResourceId).distinct().toList();
        // Domain-scoped even though the posts already are, so the check doesn't depend on callers.
        Map<Long, String> resourceDisplayNameById = resourceIds.isEmpty()
                ? Map.of()
                : resourceRepository.findByIdInAndDomainIdAndDeletedAtIsNull(resourceIds, domainId).stream()
                        .collect(Collectors.toMap(Resource::getId, Resource::getDisplayName));
        return posts.map(post -> postMapper.toResponse(post,
                flagsByPostId.getOrDefault(post.getId(), List.of()),
                replyCountByPostId.getOrDefault(post.getId(), 0L),
                resourceDisplayNameById.get(post.getResourceId())));
    }

    /**
     * Applies an edit. If it changes {@code bodyText} or {@code data}, the current version is first
     * copied to {@code post_revision} and {@code revision} goes up by one; otherwise nothing is
     * recorded (design-spec.md decision #13).
     */
    @Transactional
    public PostResponse update(Long postId, PostUpdateRequest request, DomainRef domain) {
        Post post = getActive(postId, domain.id());
        requireOwner(post, request.userId());
        Map<String, Object> data = request.data() == null ? post.getData() : request.data();
        if (post.getBodyText().equals(request.bodyText()) && Objects.equals(post.getData(), data)) {
            return postMapper.toResponse(post);
        }
        postRevisionRepository.save(revisionOf(post));
        post.setBodyText(request.bodyText());
        post.setData(data);
        post.setRevision(post.getRevision() + 1);
        // Flushed so the response carries the new updatedAt, which auditing sets on flush.
        return postMapper.toResponse(postRepository.saveAndFlush(post));
    }

    /** Earlier versions, newest first. The current version is the post itself. */
    public List<PostRevisionResponse> listRevisions(Long postId, DomainRef domain) {
        Long domainId = domain.id();
        getActive(postId, domainId);
        return postRevisionRepository.findByPostIdAndDomainIdOrderByRevisionNumberDesc(postId, domainId).stream()
                .map(postRevisionMapper::toResponse)
                .toList();
    }

    private static PostRevision revisionOf(Post post) {
        return PostRevision.builder()
                .postId(post.getId())
                .domainId(post.getDomainId())
                .revisionNumber(post.getRevision())
                .bodyText(post.getBodyText())
                .data(post.getData())
                .createdAt(post.getUpdatedAt())
                .build();
    }

    @Transactional
    public void deletePost(Long postId, Long actingUserId, DomainRef domain) {
        Post post = getActive(postId, domain.id());
        requireOwner(post, actingUserId);
        // One transaction, so a failed cascade also undoes the root post's delete.
        postRepository.softDeleteSubtree(postId);
    }

    private Post getActive(Long postId, Long domainId) {
        return postRepository.findByIdAndDomainIdAndDeletedAtIsNull(postId, domainId)
                .orElseThrow(() -> NotFoundException.of("Post", postId));
    }

    /**
     * For endpoints that take a raw userId (design-spec.md §3). Returns the user so a new Post can
     * set {@code user}, which the mapper reads for {@code username}.
     */
    private AppUser requireUserInDomain(Long userId, Long domainId) {
        return appUserRepository.findByIdAndDomainId(userId, domainId)
                .orElseThrow(() -> NotFoundException.of("AppUser", userId));
    }

    private void requireOwner(Post post, Long actingUserId) {
        if (!post.getUserId().equals(actingUserId)) {
            throw new ForbiddenOperationException(
                    "User " + actingUserId + " does not own post " + post.getId());
        }
    }
}
