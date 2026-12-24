package com.jp.projects.posts.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.jp.projects.posts.dto.post.PostCreateRequest;
import com.jp.projects.posts.dto.post.PostCreateResponse;
import com.jp.projects.posts.dto.post.PostResponse;
import com.jp.projects.posts.dto.post.PostRevisionResponse;
import com.jp.projects.posts.dto.post.PostUpdateRequest;
import com.jp.projects.posts.dto.post.ReplyCreateRequest;
import com.jp.projects.posts.dto.postflag.PostFlagCreateRequest;
import com.jp.projects.posts.dto.postflag.PostFlagResponse;
import com.jp.projects.posts.entity.AppUser;
import com.jp.projects.posts.entity.Post;
import com.jp.projects.posts.entity.PostRevision;
import com.jp.projects.posts.entity.Resource;
import com.jp.projects.posts.exception.ForbiddenOperationException;
import com.jp.projects.posts.exception.InvalidRequestException;
import com.jp.projects.posts.exception.NotFoundException;
import com.jp.projects.posts.mapper.PostMapper;
import com.jp.projects.posts.mapper.PostRevisionMapper;
import com.jp.projects.posts.repository.AppUserRepository;
import com.jp.projects.posts.repository.PostRepository;
import com.jp.projects.posts.repository.PostRevisionRepository;
import com.jp.projects.posts.repository.ResourceRepository;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class PostServiceTest {

    private static final Long DOMAIN_ID = 1L;
    private static final DomainRef DOMAIN = new DomainRef(DOMAIN_ID, "imdb");
    private static final Instant UPDATED_AT = Instant.parse("2026-12-01T10:00:00Z");

    @Mock
    private PostRepository postRepository;
    @Mock
    private ResourceRepository resourceRepository;
    @Mock
    private AppUserRepository appUserRepository;
    @Mock
    private PostFlagService postFlagService;
    @Mock
    private PostMapper postMapper;
    @Mock
    private PostRevisionRepository postRevisionRepository;
    @Mock
    private PostRevisionMapper postRevisionMapper;

    @InjectMocks
    private PostService postService;

    @Test
    void createReply_derivesResourceIdFromParent_ratherThanClient() {
        Post parent = Post.builder().id(1L).domainId(DOMAIN_ID).resourceId(42L).userId(1L).bodyText("root").build();
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.of(parent));
        when(appUserRepository.findByIdAndDomainId(2L, DOMAIN_ID))
                .thenReturn(Optional.of(AppUser.builder().id(2L).domainId(DOMAIN_ID).username("replier").build()));
        when(postRepository.save(any(Post.class))).thenAnswer(inv -> inv.getArgument(0));
        when(postMapper.toResponse(any(Post.class))).thenAnswer(inv -> {
            Post p = inv.getArgument(0);
            return new PostResponse(p.getId(), p.getResourceId(), p.getUserId(), p.getUser() != null ? p.getUser().getUsername() : null, p.getParentPostId(),
                    p.getBodyText(), p.getData(), null, null, 1, List.of(), 0L, null);
        });

        ReplyCreateRequest request = new ReplyCreateRequest(2L, "a reply", null);
        PostResponse response = postService.createReply(1L, request, DOMAIN);

        assertThat(response.resourceId()).isEqualTo(42L);
        assertThat(response.parentPostId()).isEqualTo(1L);
        assertThat(response.username()).isEqualTo("replier");
        verify(postRepository).save(any(Post.class));
    }

    @Test
    void createReply_missingParent_throwsNotFound() {
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(99L, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> postService.createReply(99L, new ReplyCreateRequest(1L, "x", null), DOMAIN))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void update_wrongUser_throwsForbiddenAndRecordsNothing() {
        Post post = editablePost(Map.of("kind", "entry"));
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.of(post));

        assertThatThrownBy(() -> postService.update(1L, new PostUpdateRequest(999L, "hacked", null), DOMAIN))
                .isInstanceOf(ForbiddenOperationException.class);
        verifyNoInteractions(postRevisionRepository);
        assertThat(post.getBodyText()).isEqualTo("original");
    }

    @Test
    void update_anotherDomainsPost_throwsNotFound() {
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> postService.update(1L, new PostUpdateRequest(1L, "x", Map.of()), DOMAIN))
                .isInstanceOf(NotFoundException.class);
        verifyNoInteractions(postRevisionRepository);
    }

    @Test
    void update_bodyTextOnly_keepsDataAndRecordsTheOldVersion() {
        Map<String, Object> data = Map.of("kind", "entry", "severity", 3);
        Post post = editablePost(data);
        stubEdit(post);

        postService.update(1L, new PostUpdateRequest(1L, "edited", null), DOMAIN);

        assertThat(post.getBodyText()).isEqualTo("edited");
        assertThat(post.getData()).isEqualTo(data);
        assertThat(post.getRevision()).isEqualTo(3);
        PostRevision saved = savedRevision();
        assertThat(saved.getPostId()).isEqualTo(1L);
        assertThat(saved.getDomainId()).isEqualTo(DOMAIN_ID);
        assertThat(saved.getRevisionNumber()).isEqualTo(2);
        assertThat(saved.getBodyText()).isEqualTo("original");
        assertThat(saved.getData()).isEqualTo(data);
        assertThat(saved.getCreatedAt()).isEqualTo(UPDATED_AT);
        verify(postRepository).saveAndFlush(post);
    }

    @Test
    void update_withData_replacesTheWholeObject() {
        Post post = editablePost(Map.of("kind", "entry", "severity", 3, "impact", "kept?"));
        stubEdit(post);
        Map<String, Object> replacement = Map.of("kind", "entry", "severity", 4);

        postService.update(1L, new PostUpdateRequest(1L, "original", replacement), DOMAIN);

        assertThat(post.getData()).isEqualTo(replacement);
        assertThat(post.getRevision()).isEqualTo(3);
        assertThat(savedRevision().getData()).containsEntry("impact", "kept?");
    }

    @Test
    void update_emptyData_clearsIt() {
        Post post = editablePost(Map.of("kind", "entry"));
        stubEdit(post);

        postService.update(1L, new PostUpdateRequest(1L, "original", Map.of()), DOMAIN);

        assertThat(post.getData()).isEmpty();
        assertThat(post.getRevision()).isEqualTo(3);
    }

    @Test
    void update_nothingChanged_recordsNoRevision() {
        Post post = editablePost(new HashMap<>(Map.of("kind", "entry", "severity", 3)));
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.of(post));

        postService.update(1L, new PostUpdateRequest(1L, "original", Map.of("severity", 3, "kind", "entry")), DOMAIN);
        postService.update(1L, new PostUpdateRequest(1L, "original", null), DOMAIN);

        verifyNoInteractions(postRevisionRepository);
        verify(postRepository, never()).saveAndFlush(any());
        assertThat(post.getRevision()).isEqualTo(2);
    }

    @Test
    void update_nullDataToEmpty_countsAsAChange() {
        Post post = editablePost(null);
        stubEdit(post);

        postService.update(1L, new PostUpdateRequest(1L, "original", Map.of()), DOMAIN);

        assertThat(post.getRevision()).isEqualTo(3);
        assertThat(savedRevision().getData()).isNull();
    }

    @Test
    void listRevisions_mapsTheRepositoryOrder() {
        Post post = editablePost(null);
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.of(post));
        PostRevision newer = PostRevision.builder().id(11L).revisionNumber(2).build();
        PostRevision older = PostRevision.builder().id(10L).revisionNumber(1).build();
        when(postRevisionRepository.findByPostIdAndDomainIdOrderByRevisionNumberDesc(1L, DOMAIN_ID))
                .thenReturn(List.of(newer, older));
        when(postRevisionMapper.toResponse(any(PostRevision.class))).thenAnswer(inv -> {
            PostRevision r = inv.getArgument(0);
            return new PostRevisionResponse(r.getId(), 1L, r.getRevisionNumber(), null, null, null, null);
        });

        List<PostRevisionResponse> revisions = postService.listRevisions(1L, DOMAIN);

        assertThat(revisions).extracting(PostRevisionResponse::revisionNumber).containsExactly(2, 1);
    }

    @Test
    void listRevisions_anotherDomainsPost_throwsNotFound() {
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> postService.listRevisions(1L, DOMAIN)).isInstanceOf(NotFoundException.class);
        verifyNoInteractions(postRevisionRepository);
    }

    /** At revision 2, owned by user 1. */
    private static Post editablePost(Map<String, Object> data) {
        return Post.builder().id(1L).domainId(DOMAIN_ID).resourceId(1L).userId(1L).bodyText("original")
                .data(data).revision(2).updatedAt(UPDATED_AT).build();
    }

    private void stubEdit(Post post) {
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.of(post));
        when(postRepository.saveAndFlush(post)).thenReturn(post);
    }

    private PostRevision savedRevision() {
        ArgumentCaptor<PostRevision> captor = ArgumentCaptor.forClass(PostRevision.class);
        verify(postRevisionRepository).save(captor.capture());
        return captor.getValue();
    }

    @Test
    void deletePost_ownerVerified_cascadesToSubtree() {
        Post post = Post.builder().id(1L).domainId(DOMAIN_ID).resourceId(1L).userId(1L).bodyText("root").build();
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.of(post));

        postService.deletePost(1L, 1L, DOMAIN);

        verify(postRepository).softDeleteSubtree(eq(1L));
    }

    @Test
    void deletePost_nonOwner_throwsForbiddenAndDeletesNothing() {
        Post post = Post.builder().id(1L).domainId(DOMAIN_ID).resourceId(1L).userId(1L).bodyText("root").build();
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(1L, DOMAIN_ID)).thenReturn(Optional.of(post));

        assertThatThrownBy(() -> postService.deletePost(1L, 999L, DOMAIN))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(postRepository, never()).softDeleteSubtree(any());
    }

    @Test
    void createPost_withPostType_flagsTheNewPostAsItsAuthor() {
        AppUser author = AppUser.builder().id(7L).domainId(DOMAIN_ID).username("jdoe").build();
        when(appUserRepository.findByDomainIdAndUsername(DOMAIN_ID, "jdoe")).thenReturn(Optional.of(author));
        when(resourceRepository.findByIdAndDomainIdAndDeletedAtIsNull(5L, DOMAIN_ID))
                .thenReturn(Optional.of(Resource.builder().id(5L).domainId(DOMAIN_ID).build()));
        when(postRepository.save(any(Post.class))).thenAnswer(inv -> {
            Post saved = inv.getArgument(0);
            saved.setId(10L);
            return saved;
        });
        PostFlagResponse flag = new PostFlagResponse(20L, 10L, null, (short) 3, null, null);
        when(postFlagService.addOrUpdateFlag(10L, new PostFlagCreateRequest(7L, 2L, 3), DOMAIN)).thenReturn(flag);

        PostCreateRequest request = new PostCreateRequest("jdoe", 5L, null, "hello", 2L, 3, null);
        PostCreateResponse response = postService.createPost(request, DOMAIN);

        assertThat(response.flag()).isEqualTo(flag);
    }

    @Test
    void createPost_topLevel_resolvesAuthorByUsername() {
        AppUser author = AppUser.builder().id(7L).domainId(DOMAIN_ID).username("jdoe").build();
        when(appUserRepository.findByDomainIdAndUsername(DOMAIN_ID, "jdoe")).thenReturn(Optional.of(author));
        when(resourceRepository.findByIdAndDomainIdAndDeletedAtIsNull(5L, DOMAIN_ID))
                .thenReturn(Optional.of(Resource.builder().id(5L).domainId(DOMAIN_ID).build()));
        when(postRepository.save(any(Post.class))).thenAnswer(inv -> inv.getArgument(0));
        when(postMapper.toResponse(any(Post.class))).thenAnswer(inv -> {
            Post p = inv.getArgument(0);
            return new PostResponse(p.getId(), p.getResourceId(), p.getUserId(), p.getUser() != null ? p.getUser().getUsername() : null, p.getParentPostId(),
                    p.getBodyText(), p.getData(), null, null, 1, List.of(), 0L, null);
        });

        PostCreateRequest request = new PostCreateRequest("jdoe", 5L, null, "hello", null, null, null);
        PostCreateResponse response = postService.createPost(request, DOMAIN);

        assertThat(response.post().userId()).isEqualTo(7L);
        assertThat(response.post().username()).isEqualTo("jdoe");
        assertThat(response.post().resourceId()).isEqualTo(5L);
        assertThat(response.flag()).isNull();
        verifyNoInteractions(postFlagService);
    }

    @Test
    void createPost_withParent_derivesResourceIdAndIgnoresClientValue() {
        AppUser author = AppUser.builder().id(7L).domainId(DOMAIN_ID).username("jdoe").build();
        when(appUserRepository.findByDomainIdAndUsername(DOMAIN_ID, "jdoe")).thenReturn(Optional.of(author));
        Post parent = Post.builder().id(3L).domainId(DOMAIN_ID).resourceId(42L).userId(1L).bodyText("root").build();
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(3L, DOMAIN_ID)).thenReturn(Optional.of(parent));
        when(postRepository.save(any(Post.class))).thenAnswer(inv -> inv.getArgument(0));
        when(postMapper.toResponse(any(Post.class))).thenAnswer(inv -> {
            Post p = inv.getArgument(0);
            return new PostResponse(p.getId(), p.getResourceId(), p.getUserId(), p.getUser() != null ? p.getUser().getUsername() : null, p.getParentPostId(),
                    p.getBodyText(), p.getData(), null, null, 1, List.of(), 0L, null);
        });

        // resourceId 999 must be ignored in favor of the parent's.
        PostCreateRequest request = new PostCreateRequest("jdoe", 999L, 3L, "a reply", null, null, null);
        PostCreateResponse response = postService.createPost(request, DOMAIN);

        assertThat(response.post().resourceId()).isEqualTo(42L);
        assertThat(response.post().parentPostId()).isEqualTo(3L);
    }

    @Test
    void createPost_postTypeWithoutScore_throwsInvalidRequest() {
        PostCreateRequest request = new PostCreateRequest("jdoe", 5L, null, "hello", 1L, null, null);

        assertThatThrownBy(() -> postService.createPost(request, DOMAIN))
                .isInstanceOf(InvalidRequestException.class);
    }

    @Test
    void createPost_unknownUsername_throwsNotFound() {
        when(appUserRepository.findByDomainIdAndUsername(DOMAIN_ID, "ghost")).thenReturn(Optional.empty());

        PostCreateRequest request = new PostCreateRequest("ghost", 5L, null, "hello", null, null, null);

        assertThatThrownBy(() -> postService.createPost(request, DOMAIN))
                .isInstanceOf(NotFoundException.class);
    }
}
