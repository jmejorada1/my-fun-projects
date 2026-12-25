package com.jp.projects.posts.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jp.projects.posts.config.CurrentDomainArgumentResolver;
import com.jp.projects.posts.config.SecurityConfig;
import com.jp.projects.posts.config.WebMvcConfig;
import com.jp.projects.posts.dto.attachment.AttachmentResponse;
import com.jp.projects.posts.exception.ConflictException;
import com.jp.projects.posts.exception.FileTooLargeException;
import com.jp.projects.posts.exception.NotFoundException;
import com.jp.projects.posts.exception.UnsupportedFileTypeException;
import com.jp.projects.posts.service.AttachmentService;
import com.jp.projects.posts.service.DomainRef;
import com.jp.projects.posts.service.DomainService;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@WebMvcTest(AttachmentController.class)
@Import({SecurityConfig.class, WebMvcConfig.class, CurrentDomainArgumentResolver.class})
class AttachmentControllerTest {

    private static final DomainRef DOMAIN = new DomainRef(1L, "diary/cya");
    private static final byte[] BYTES = {(byte) 0x89, 'P', 'N', 'G'};
    private static final AttachmentResponse METADATA = new AttachmentResponse(
            3L, 5L, "shot.png", "image/png", 4, "a".repeat(64), Instant.parse("2026-12-24T12:00:00Z"));

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AttachmentService attachmentService;

    @MockitoBean
    private DomainService domainService;

    @BeforeEach
    void resolveDomain() {
        when(domainService.requireByName("diary/cya")).thenReturn(DOMAIN);
    }

    @Test
    void upload_passesTheFilesNameAndBytes_andReturns201() throws Exception {
        when(attachmentService.upload(eq(5L), eq(7L), any(), eq(DOMAIN))).thenReturn(METADATA);

        upload(new MockMultipartFile("file", "shot.png", "text/plain", BYTES))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sha256").value("a".repeat(64)))
                .andExpect(jsonPath("$.contentType").value("image/png"));

        ArgumentCaptor<AttachmentService.Upload> upload = ArgumentCaptor.forClass(AttachmentService.Upload.class);
        verify(attachmentService).upload(eq(5L), eq(7L), upload.capture(), eq(DOMAIN));
        assertThat(upload.getValue().originalFilename()).isEqualTo("shot.png");
        assertThat(upload.getValue().bytes()).isEqualTo(BYTES);
    }

    @Test
    void upload_withoutAFilePart_is400() throws Exception {
        upload(new MockMultipartFile("other", "shot.png", "image/png", BYTES))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(attachmentService);
    }

    @Test
    void upload_withoutAUser_is400() throws Exception {
        mockMvc.perform(multipart("/posts/5/attachments")
                        .file(new MockMultipartFile("file", "shot.png", "image/png", BYTES))
                        .header("X-Domain", "diary/cya"))
                .andExpect(status().isBadRequest());
        verifyNoInteractions(attachmentService);
    }

    @Test
    void upload_unsupportedType_is415() throws Exception {
        when(attachmentService.upload(any(), any(), any(), any()))
                .thenThrow(new UnsupportedFileTypeException("Only PNG, JPEG and WebP images can be attached"));

        upload(new MockMultipartFile("file", "x.svg", "image/svg+xml", BYTES))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.detail").value("Only PNG, JPEG and WebP images can be attached"));
    }

    @Test
    void upload_tooLarge_is413() throws Exception {
        when(attachmentService.upload(any(), any(), any(), any()))
                .thenThrow(new FileTooLargeException("A file can be at most 10 MB"));

        upload(new MockMultipartFile("file", "x.png", "image/png", BYTES))
                .andExpect(status().isContentTooLarge())
                .andExpect(jsonPath("$.detail").value("A file can be at most 10 MB"));
    }

    @Test
    void upload_overTheMultipartCeiling_is413WithTheSameMessage() throws Exception {
        when(attachmentService.upload(any(), any(), any(), any()))
                .thenThrow(new MaxUploadSizeExceededException(12L * 1024 * 1024));

        upload(new MockMultipartFile("file", "x.png", "image/png", BYTES))
                .andExpect(status().isContentTooLarge())
                .andExpect(jsonPath("$.detail").value("A file can be at most 10 MB"));
    }

    @Test
    void upload_overTheLimit_is409() throws Exception {
        when(attachmentService.upload(any(), any(), any(), any()))
                .thenThrow(new ConflictException("A post can have at most 10 attachments"));

        upload(new MockMultipartFile("file", "x.png", "image/png", BYTES))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("A post can have at most 10 attachments"));
    }

    @Test
    void listByPost_returnsMetadata() throws Exception {
        when(attachmentService.listByPost(5L, DOMAIN)).thenReturn(List.of(METADATA));

        mockMvc.perform(get("/posts/5/attachments").header("X-Domain", "diary/cya"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(3))
                .andExpect(jsonPath("$[0].content").doesNotExist());
    }

    @Test
    void listByUser_passesThePage() throws Exception {
        when(attachmentService.listByUser(eq(7L), eq(DOMAIN), any()))
                .thenReturn(new PageImpl<>(List.of(METADATA), PageRequest.of(1, 50), 51));

        mockMvc.perform(get("/users/7/attachments?page=1&size=50").header("X-Domain", "diary/cya"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].postId").value(5));

        verify(attachmentService).listByUser(7L, DOMAIN, PageRequest.of(1, 50));
    }

    @Test
    void content_servesTheStoredBytesWithSafeHeaders() throws Exception {
        when(attachmentService.content(3L, DOMAIN))
                .thenReturn(new AttachmentService.Content("image/png", "Screenshot 9.41 PM \"x\".png", BYTES));

        mockMvc.perform(get("/attachments/3/content").header("X-Domain", "diary/cya"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/png"))
                .andExpect(header().string("Content-Length", "4"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().string("Content-Disposition",
                        "inline; filename=\"Screenshot 9.41 PM \\\"x\\\".png\"; "
                                + "filename*=UTF-8''Screenshot%209.41%20PM%20%22x%22.png"))
                .andExpect(content().bytes(BYTES));
    }

    @Test
    void content_notFound_is404() throws Exception {
        when(attachmentService.content(3L, DOMAIN)).thenThrow(NotFoundException.of("Attachment", 3L));

        mockMvc.perform(get("/attachments/3/content").header("X-Domain", "diary/cya"))
                .andExpect(status().isNotFound());
    }

    @Test
    void delete_is204() throws Exception {
        mockMvc.perform(delete("/attachments/3").header("X-Domain", "diary/cya").header("X-User-Id", "7"))
                .andExpect(status().isNoContent());

        verify(attachmentService).delete(3L, 7L, DOMAIN);
    }

    private ResultActions upload(MockMultipartFile file) throws Exception {
        return mockMvc.perform(multipart("/posts/5/attachments")
                .file(file)
                .header("X-Domain", "diary/cya")
                .header("X-User-Id", "7"));
    }
}
