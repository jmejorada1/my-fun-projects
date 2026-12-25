package com.jp.projects.posts.web;

import com.jp.projects.posts.dto.attachment.AttachmentResponse;
import com.jp.projects.posts.service.AttachmentService;
import com.jp.projects.posts.service.DomainRef;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequiredArgsConstructor
public class AttachmentController {

    private final AttachmentService attachmentService;

    @PostMapping(path = "/posts/{postId}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public AttachmentResponse upload(@PathVariable Long postId, @RequestHeader("X-User-Id") Long actingUserId,
                                     @RequestPart("file") MultipartFile file,
                                     @CurrentDomain DomainRef domain) throws IOException {
        return attachmentService.upload(postId, actingUserId,
                new AttachmentService.Upload(file.getOriginalFilename(), file.getBytes()), domain);
    }

    @GetMapping("/posts/{postId}/attachments")
    public List<AttachmentResponse> listByPost(@PathVariable Long postId, @CurrentDomain DomainRef domain) {
        return attachmentService.listByPost(postId, domain);
    }

    @GetMapping("/users/{userId}/attachments")
    public Page<AttachmentResponse> listByUser(@PathVariable Long userId, Pageable pageable,
                                               @CurrentDomain DomainRef domain) {
        return attachmentService.listByUser(userId, domain, pageable);
    }

    /** nosniff and the stored, sniffed type keep the browser from running it as anything else (spec §4.5). */
    @GetMapping("/attachments/{attachmentId}/content")
    public ResponseEntity<byte[]> content(@PathVariable Long attachmentId, @CurrentDomain DomainRef domain) {
        AttachmentService.Content content = attachmentService.content(attachmentId, domain);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(content.contentType()))
                .contentLength(content.bytes().length)
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename(content.filename(), StandardCharsets.UTF_8).build().toString())
                .cacheControl(CacheControl.noStore())
                .body(content.bytes());
    }

    @DeleteMapping("/attachments/{attachmentId}")
    public ResponseEntity<Void> delete(@PathVariable Long attachmentId,
                                       @RequestHeader("X-User-Id") Long actingUserId,
                                       @CurrentDomain DomainRef domain) {
        attachmentService.delete(attachmentId, actingUserId, domain);
        return ResponseEntity.noContent().build();
    }
}
