package com.jp.projects.posts.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.jp.projects.posts.entity.AppUser;
import com.jp.projects.posts.entity.Post;
import com.jp.projects.posts.entity.PostAttachment;
import com.jp.projects.posts.exception.ConflictException;
import com.jp.projects.posts.exception.FileTooLargeException;
import com.jp.projects.posts.exception.ForbiddenOperationException;
import com.jp.projects.posts.exception.InvalidRequestException;
import com.jp.projects.posts.exception.NotFoundException;
import com.jp.projects.posts.exception.UnsupportedFileTypeException;
import com.jp.projects.posts.mapper.PostAttachmentMapper;
import com.jp.projects.posts.repository.AppUserRepository;
import com.jp.projects.posts.repository.PostAttachmentRepository;
import com.jp.projects.posts.repository.PostAttachmentRepository.AttachmentMetadata;
import com.jp.projects.posts.repository.PostRepository;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

@ExtendWith(MockitoExtension.class)
class AttachmentServiceTest {

    private static final Long DOMAIN_ID = 1L;
    private static final DomainRef DOMAIN = new DomainRef(DOMAIN_ID, "diary/cya");
    private static final Long POST_ID = 5L;
    private static final Long AUTHOR_ID = 7L;

    static final byte[] PNG = bytes(0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0, 0, 13);
    static final byte[] JPEG = bytes(0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 'J', 'F', 'I', 'F');
    static final byte[] WEBP = bytes('R', 'I', 'F', 'F', 36, 0, 0, 0, 'W', 'E', 'B', 'P', 'V', 'P', '8', ' ');

    @Mock
    private PostAttachmentRepository attachmentRepository;
    @Mock
    private PostRepository postRepository;
    @Mock
    private AppUserRepository appUserRepository;
    @Mock
    private PostAttachmentMapper attachmentMapper;

    @InjectMocks
    private AttachmentService attachmentService;

    @ParameterizedTest
    @CsvSource({"png, image/png", "jpeg, image/jpeg", "webp, image/webp"})
    void upload_allowedImage_storesItWithTheSniffedTypeAndItsHash(String kind, String expectedType) {
        byte[] bytes = switch (kind) {
            case "png" -> PNG;
            case "jpeg" -> JPEG;
            default -> WEBP;
        };
        givenPostOwnedBy(AUTHOR_ID);

        attachmentService.upload(POST_ID, AUTHOR_ID, new AttachmentService.Upload("shot.bin", bytes), DOMAIN);

        PostAttachment saved = savedAttachment();
        assertThat(saved.getContentType()).isEqualTo(expectedType);
        assertThat(saved.getContent()).isEqualTo(bytes);
        assertThat(saved.getSizeBytes()).isEqualTo(bytes.length);
        assertThat(saved.getSha256()).isEqualTo(AttachmentService.sha256(bytes)).hasSize(64);
        assertThat(saved.getPostId()).isEqualTo(POST_ID);
        assertThat(saved.getDomainId()).isEqualTo(DOMAIN_ID);
        assertThat(saved.getUserId()).isEqualTo(AUTHOR_ID);
        assertThat(saved.getOriginalFilename()).isEqualTo("shot.bin");
    }

    @Test
    void sha256_isTheStandardHexDigest() {
        assertThat(AttachmentService.sha256("abc".getBytes(StandardCharsets.US_ASCII)))
                .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>",
            "GIF89a\u0001\u0000\u0001\u0000",
            "just some text renamed to .png",
            "RIFF\u0024\u0000\u0000\u0000WAVEfmt ",
    })
    void upload_anythingButPngJpegOrWebp_is415(String content) {
        givenPostOwnedBy(AUTHOR_ID);

        assertThatThrownBy(() -> attachmentService.upload(POST_ID, AUTHOR_ID,
                new AttachmentService.Upload("evil.png", content.getBytes(StandardCharsets.ISO_8859_1)), DOMAIN))
                .isInstanceOf(UnsupportedFileTypeException.class);
        verify(attachmentRepository, never()).saveAndFlush(any());
    }

    @Test
    void upload_aTruncatedSignature_is415() {
        givenPostOwnedBy(AUTHOR_ID);

        assertThatThrownBy(() -> attachmentService.upload(POST_ID, AUTHOR_ID,
                new AttachmentService.Upload("a.png", Arrays.copyOf(PNG, 7)), DOMAIN))
                .isInstanceOf(UnsupportedFileTypeException.class);
    }

    @Test
    void upload_emptyFile_is400() {
        givenPostOwnedBy(AUTHOR_ID);

        assertThatThrownBy(() -> attachmentService.upload(POST_ID, AUTHOR_ID,
                new AttachmentService.Upload("a.png", new byte[0]), DOMAIN))
                .isInstanceOf(InvalidRequestException.class);
    }

    @Test
    void upload_overTenMegabytes_is413() {
        givenPostOwnedBy(AUTHOR_ID);
        byte[] big = Arrays.copyOf(PNG, AttachmentService.MAX_BYTES + 1);

        assertThatThrownBy(() -> attachmentService.upload(POST_ID, AUTHOR_ID,
                new AttachmentService.Upload("a.png", big), DOMAIN))
                .isInstanceOf(FileTooLargeException.class);
    }

    @Test
    void upload_exactlyTenMegabytes_isAccepted() {
        givenPostOwnedBy(AUTHOR_ID);

        attachmentService.upload(POST_ID, AUTHOR_ID,
                new AttachmentService.Upload("a.png", Arrays.copyOf(PNG, AttachmentService.MAX_BYTES)), DOMAIN);

        assertThat(savedAttachment().getSizeBytes()).isEqualTo(AttachmentService.MAX_BYTES);
    }

    @Test
    void upload_eleventhFile_is409() {
        givenPostOwnedBy(AUTHOR_ID);
        when(attachmentRepository.countByPostIdAndDomainIdAndDeletedAtIsNull(POST_ID, DOMAIN_ID)).thenReturn(10L);

        assertThatThrownBy(() -> attachmentService.upload(POST_ID, AUTHOR_ID,
                new AttachmentService.Upload("a.png", PNG), DOMAIN))
                .isInstanceOf(ConflictException.class);
        verify(attachmentRepository, never()).saveAndFlush(any());
    }

    @Test
    void upload_tenthFile_isAccepted() {
        givenPostOwnedBy(AUTHOR_ID);
        when(attachmentRepository.countByPostIdAndDomainIdAndDeletedAtIsNull(POST_ID, DOMAIN_ID)).thenReturn(9L);

        attachmentService.upload(POST_ID, AUTHOR_ID, new AttachmentService.Upload("a.png", PNG), DOMAIN);

        verify(attachmentRepository).saveAndFlush(any());
    }

    @Test
    void upload_notThePostsAuthor_is403() {
        givenPostOwnedBy(AUTHOR_ID);

        assertThatThrownBy(() -> attachmentService.upload(POST_ID, 99L,
                new AttachmentService.Upload("a.png", PNG), DOMAIN))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(attachmentRepository, never()).saveAndFlush(any());
    }

    @Test
    void upload_postNotInThisDomain_is404() {
        when(postRepository.findActiveForUpdate(POST_ID, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> attachmentService.upload(POST_ID, AUTHOR_ID,
                new AttachmentService.Upload("a.png", PNG), DOMAIN))
                .isInstanceOf(NotFoundException.class);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', nullValues = "NULL", value = {
            "Screenshot 2026-12-24 at 9.41.03 PM.png | Screenshot 2026-12-24 at 9.41.03 PM.png",
            "C:\\Users\\me\\Desktop\\shot.png        | shot.png",
            "/home/me/shot.png                       | shot.png",
            "'  spaced.png  '                        | spaced.png",
            "NULL                                    | screenshot",
            "folder/                                 | screenshot",
    })
    void cleanFilename_dropsPathsAndBlanks(String original, String expected) {
        assertThat(AttachmentService.cleanFilename(original)).isEqualTo(expected);
    }

    @Test
    void cleanFilename_dropsControlCharacters() {
        assertThat(AttachmentService.cleanFilename("a\r\nb\u0000.png")).isEqualTo("ab.png");
    }

    @Test
    void cleanFilename_keepsAtMost255CharactersWithoutSplittingOne() {
        String emoji = "\uD83D\uDCF8";
        String cleaned = AttachmentService.cleanFilename(emoji.repeat(300));

        assertThat(cleaned.codePointCount(0, cleaned.length())).isEqualTo(255);
        assertThat(cleaned).isEqualTo(emoji.repeat(255));
    }

    @Test
    void listByPost_postNotInThisDomain_is404() {
        when(postRepository.findByIdAndDomainIdAndDeletedAtIsNull(POST_ID, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> attachmentService.listByPost(POST_ID, DOMAIN))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void listByUser_dropsTheClientsSort() {
        when(appUserRepository.findByIdAndDomainId(AUTHOR_ID, DOMAIN_ID)).thenReturn(Optional.of(new AppUser()));
        when(attachmentRepository.findMetadataByUser(any(), any(), any())).thenReturn(Page.empty());

        attachmentService.listByUser(AUTHOR_ID, DOMAIN, PageRequest.of(2, 50, Sort.by("content")));

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(attachmentRepository).findMetadataByUser(eq(AUTHOR_ID),
                eq(DOMAIN_ID), pageable.capture());
        assertThat(pageable.getValue()).isEqualTo(PageRequest.of(2, 50));
    }

    @Test
    void listByUser_userNotInThisDomain_is404() {
        when(appUserRepository.findByIdAndDomainId(AUTHOR_ID, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> attachmentService.listByUser(AUTHOR_ID, DOMAIN, PageRequest.of(0, 20)))
                .isInstanceOf(NotFoundException.class);
    }

    @Test
    void content_notInThisDomain_is404() {
        when(attachmentRepository.findContent(3L, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> attachmentService.content(3L, DOMAIN)).isInstanceOf(NotFoundException.class);
    }

    @Test
    void content_returnsTheStoredBytesTypeAndName() {
        PostAttachment stored = PostAttachment.builder()
                .contentType("image/png").originalFilename("shot.png").content(PNG).build();
        when(attachmentRepository.findContent(3L, DOMAIN_ID)).thenReturn(Optional.of(stored));

        AttachmentService.Content content = attachmentService.content(3L, DOMAIN);

        assertThat(content).isEqualTo(new AttachmentService.Content("image/png", "shot.png", PNG));
    }

    @Test
    void delete_byTheUploader_softDeletes() {
        givenAttachmentUploadedBy(AUTHOR_ID);

        attachmentService.delete(3L, AUTHOR_ID, DOMAIN);

        verify(attachmentRepository).softDelete(3L);
    }

    @Test
    void delete_bySomeoneElse_is403() {
        givenAttachmentUploadedBy(AUTHOR_ID);

        assertThatThrownBy(() -> attachmentService.delete(3L, 99L, DOMAIN))
                .isInstanceOf(ForbiddenOperationException.class);
        verify(attachmentRepository, never()).softDelete(anyLong());
    }

    @Test
    void delete_notInThisDomain_is404() {
        when(attachmentRepository.findMetadata(3L, DOMAIN_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> attachmentService.delete(3L, AUTHOR_ID, DOMAIN))
                .isInstanceOf(NotFoundException.class);
    }

    private void givenPostOwnedBy(Long userId) {
        Post post = Post.builder().id(POST_ID).domainId(DOMAIN_ID).userId(userId).build();
        when(postRepository.findActiveForUpdate(POST_ID, DOMAIN_ID)).thenReturn(Optional.of(post));
    }

    private void givenAttachmentUploadedBy(Long userId) {
        AttachmentMetadata metadata = mock(AttachmentMetadata.class);
        when(metadata.getUserId()).thenReturn(userId);
        when(attachmentRepository.findMetadata(3L, DOMAIN_ID)).thenReturn(Optional.of(metadata));
    }

    private PostAttachment savedAttachment() {
        ArgumentCaptor<PostAttachment> captor = ArgumentCaptor.forClass(PostAttachment.class);
        verify(attachmentRepository).saveAndFlush(captor.capture());
        return captor.getValue();
    }

    private static byte[] bytes(int... values) {
        byte[] out = new byte[values.length];
        for (int i = 0; i < values.length; i++) {
            out[i] = (byte) values[i];
        }
        return out;
    }
}
