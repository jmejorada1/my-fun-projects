package com.jp.projects.posts.service;

import com.jp.projects.posts.dto.attachment.AttachmentResponse;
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
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Screenshots attached to posts (React diary spec §4.5): stored byte for byte, typed by content. */
@Service
@Transactional(readOnly = true)
@RequiredArgsConstructor
public class AttachmentService {

    /** 10 MB (MiB, as Spring counts {@code 10MB}); the multipart limits are a ceiling just above it. */
    public static final int MAX_BYTES = 10 * 1024 * 1024;
    public static final int MAX_PER_POST = 10;
    static final int MAX_FILENAME_LENGTH = 255;
    static final String FALLBACK_FILENAME = "screenshot";

    private final PostAttachmentRepository attachmentRepository;
    private final PostRepository postRepository;
    private final AppUserRepository appUserRepository;
    private final PostAttachmentMapper attachmentMapper;

    public record Upload(String originalFilename, byte[] bytes) {}

    public record Content(String contentType, String filename, byte[] bytes) {}

    @Transactional
    public AttachmentResponse upload(Long postId, Long actingUserId, Upload upload, DomainRef domain) {
        Long domainId = domain.id();
        Post post = postRepository.findActiveForUpdate(postId, domainId)
                .orElseThrow(() -> NotFoundException.of("Post", postId));
        requireOwner(post.getUserId(), actingUserId, "post " + postId);
        byte[] bytes = upload.bytes();
        if (bytes.length == 0) {
            throw new InvalidRequestException("The file is empty");
        }
        if (bytes.length > MAX_BYTES) {
            throw new FileTooLargeException("A file can be at most 10 MB");
        }
        String contentType = ImageSniffer.contentTypeOf(bytes)
                .orElseThrow(() -> new UnsupportedFileTypeException("Only PNG, JPEG and WebP images can be attached"));
        if (attachmentRepository.countByPostIdAndDomainIdAndDeletedAtIsNull(postId, domainId) >= MAX_PER_POST) {
            throw new ConflictException("A post can have at most " + MAX_PER_POST + " attachments");
        }
        PostAttachment attachment = PostAttachment.builder()
                .postId(postId)
                .domainId(domainId)
                .userId(actingUserId)
                .originalFilename(cleanFilename(upload.originalFilename()))
                .contentType(contentType)
                .sizeBytes(bytes.length)
                .sha256(sha256(bytes))
                .content(bytes)
                .build();
        return attachmentMapper.toResponse(attachmentRepository.saveAndFlush(attachment));
    }

    public List<AttachmentResponse> listByPost(Long postId, DomainRef domain) {
        Long domainId = domain.id();
        postRepository.findByIdAndDomainIdAndDeletedAtIsNull(postId, domainId)
                .orElseThrow(() -> NotFoundException.of("Post", postId));
        return attachmentRepository.findMetadataByPost(postId, domainId).stream()
                .map(attachmentMapper::toResponse)
                .toList();
    }

    /** Ordered by id; a client sort is ignored, since it would name fields of a projection. */
    public Page<AttachmentResponse> listByUser(Long userId, DomainRef domain, Pageable pageable) {
        Long domainId = domain.id();
        appUserRepository.findByIdAndDomainId(userId, domainId)
                .orElseThrow(() -> NotFoundException.of("AppUser", userId));
        Pageable unsorted = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
        return attachmentRepository.findMetadataByUser(userId, domainId, unsorted).map(attachmentMapper::toResponse);
    }

    public Content content(Long attachmentId, DomainRef domain) {
        PostAttachment attachment = attachmentRepository.findContent(attachmentId, domain.id())
                .orElseThrow(() -> NotFoundException.of("Attachment", attachmentId));
        return new Content(attachment.getContentType(), attachment.getOriginalFilename(), attachment.getContent());
    }

    @Transactional
    public void delete(Long attachmentId, Long actingUserId, DomainRef domain) {
        AttachmentMetadata attachment = attachmentRepository.findMetadata(attachmentId, domain.id())
                .orElseThrow(() -> NotFoundException.of("Attachment", attachmentId));
        requireOwner(attachment.getUserId(), actingUserId, "attachment " + attachmentId);
        attachmentRepository.softDelete(attachmentId);
    }

    /** Drops any path a browser sent and control characters; the name is only ever shown and encoded. */
    static String cleanFilename(String original) {
        if (original == null) {
            return FALLBACK_FILENAME;
        }
        String name = original.substring(Math.max(original.lastIndexOf('/'), original.lastIndexOf('\\')) + 1)
                .replaceAll("\\p{Cntrl}", "")
                .strip();
        if (name.isEmpty()) {
            return FALLBACK_FILENAME;
        }
        int end = name.offsetByCodePoints(0, Math.min(MAX_FILENAME_LENGTH, name.codePointCount(0, name.length())));
        return name.substring(0, end);
    }

    static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("Every JVM provides SHA-256", e);
        }
    }

    private static void requireOwner(Long ownerId, Long actingUserId, String what) {
        if (!ownerId.equals(actingUserId)) {
            throw new ForbiddenOperationException("User " + actingUserId + " does not own " + what);
        }
    }
}
