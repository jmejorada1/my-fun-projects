package com.jp.projects.posts.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.jp.projects.posts.dto.attachment.AttachmentResponse;
import com.jp.projects.posts.dto.post.PostResponse;
import com.jp.projects.posts.dto.resource.ResourceCreateRequest;
import com.jp.projects.posts.dto.resource.ResourceResponse;
import com.jp.projects.posts.dto.user.AppUserCreateRequest;
import com.jp.projects.posts.dto.user.AppUserResponse;
import com.jp.projects.posts.service.AttachmentService;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Attachments end to end, through real multipart and bytea (React diary spec §4.5). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@Testcontainers
class AttachmentsIntegrationTest {

    private static final String DOMAIN = "imdb";
    private static final byte[] PNG_SIGNATURE = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void schemaProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.hikari.schema", () -> "posts");
    }

    @Autowired
    private TestRestTemplate restTemplate;

    private AppUserResponse user;
    private PostResponse post;

    @BeforeEach
    void seed() {
        long n = System.nanoTime();
        user = send(HttpMethod.POST, "/dev/users",
                new AppUserCreateRequest("att-" + n, n + "@example.com", null, null, null), AppUserResponse.class)
                .getBody();
        ResourceResponse resource = send(HttpMethod.POST, "/resources",
                new ResourceCreateRequest("tt-att-" + n, "Attachment Movie", 1L, null), ResourceResponse.class)
                .getBody();
        post = send(HttpMethod.POST, "/resources/" + resource.id() + "/posts",
                Map.of("userId", user.id(), "bodyText", "with evidence"), PostResponse.class).getBody();
    }

    @Test
    void aScreenshotComesBackByteForByte_withItsHashAndSafeHeaders() throws Exception {
        byte[] png = png(2_000_000);

        ResponseEntity<AttachmentResponse> created = upload(post.id(), "Screenshot 2026-12-24.png", png,
                AttachmentResponse.class);

        assertThat(created.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        AttachmentResponse metadata = created.getBody();
        String expectedHash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(png));
        assertThat(metadata.sha256()).isEqualTo(expectedHash);
        assertThat(metadata.sizeBytes()).isEqualTo(png.length);
        assertThat(metadata.contentType()).isEqualTo("image/png");
        assertThat(metadata.originalFilename()).isEqualTo("Screenshot 2026-12-24.png");

        ResponseEntity<byte[]> download = send(HttpMethod.GET, "/attachments/" + metadata.id() + "/content", null,
                byte[].class);
        assertThat(download.getBody()).isEqualTo(png);
        HttpHeaders headers = download.getHeaders();
        assertThat(headers.getContentType()).isEqualTo(MediaType.IMAGE_PNG);
        assertThat(headers.getFirst("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(headers.getCacheControl()).isEqualTo("no-store");
        assertThat(headers.getContentDisposition().getType()).isEqualTo("inline");
        assertThat(headers.getContentDisposition().getFilename()).isEqualTo("Screenshot 2026-12-24.png");

        assertThat(list(post.id())).extracting(AttachmentResponse::sha256).containsExactly(expectedHash);
    }

    @Test
    void anSvgOrATextFileNamedPng_is415() {
        byte[] svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes();
        byte[] text = "not an image".getBytes();

        assertThat(upload(post.id(), "a.svg", svg, String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        assertThat(upload(post.id(), "a.png", text, String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        assertThat(list(post.id())).isEmpty();
    }

    @Test
    void overTenMegabytes_is413_withTheBodyRead() {
        ResponseEntity<String> response = upload(post.id(), "big.png", png(AttachmentService.MAX_BYTES + 1),
                String.class);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONTENT_TOO_LARGE);
        assertThat(response.getBody()).contains("A file can be at most 10 MB");
    }

    @Test
    void exactlyTenMegabytes_isAccepted() {
        assertThat(upload(post.id(), "max.png", png(AttachmentService.MAX_BYTES), String.class).getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
    }

    @Test
    void theEleventhFile_is409_andADeletedOneFreesItsPlace() {
        AttachmentResponse first = null;
        for (int i = 0; i < AttachmentService.MAX_PER_POST; i++) {
            AttachmentResponse created = upload(post.id(), "s" + i + ".png", png(100 + i), AttachmentResponse.class)
                    .getBody();
            first = first == null ? created : first;
        }

        assertThat(upload(post.id(), "s10.png", png(50), String.class).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);

        assertThat(deleteAttachment(first.id(), user.id()).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(upload(post.id(), "s10.png", png(50), String.class).getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
        assertThat(list(post.id())).hasSize(AttachmentService.MAX_PER_POST)
                .extracting(AttachmentResponse::id).doesNotContain(first.id());
        assertThat(send(HttpMethod.GET, "/attachments/" + first.id() + "/content", null, String.class)
                .getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void someoneElseCantUploadOrDelete() {
        AttachmentResponse mine = upload(post.id(), "a.png", png(10), AttachmentResponse.class).getBody();

        assertThat(upload(post.id(), "a.png", png(10), String.class, user.id() + 1).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(deleteAttachment(mine.id(), user.id() + 1).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(list(post.id())).hasSize(1);
    }

    @Test
    void anotherDomainGets404s() {
        AttachmentResponse mine = upload(post.id(), "a.png", png(10), AttachmentResponse.class).getBody();

        assertThat(send(HttpMethod.GET, "/attachments/" + mine.id() + "/content", null, String.class,
                "imdb/standard").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(send(HttpMethod.GET, "/posts/" + post.id() + "/attachments", null, String.class,
                "imdb/standard").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void deletingThePostHidesItsAttachments() {
        upload(post.id(), "a.png", png(10), AttachmentResponse.class);
        assertThat(byUser()).hasSize(1);

        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Domain", DOMAIN);
        headers.set("X-User-Id", String.valueOf(user.id()));
        restTemplate.exchange("/posts/" + post.id(), HttpMethod.DELETE, new HttpEntity<>(headers), Void.class);

        assertThat(byUser()).isEmpty();
    }

    private List<AttachmentResponse> list(Long postId) {
        return Arrays.asList(send(HttpMethod.GET, "/posts/" + postId + "/attachments", null,
                AttachmentResponse[].class).getBody());
    }

    @SuppressWarnings("unchecked")
    private List<Object> byUser() {
        Map<String, Object> page = send(HttpMethod.GET, "/users/" + user.id() + "/attachments", null, Map.class)
                .getBody();
        return (List<Object>) page.get("content");
    }

    private ResponseEntity<Void> deleteAttachment(Long id, Long actingUserId) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Domain", DOMAIN);
        headers.set("X-User-Id", String.valueOf(actingUserId));
        return restTemplate.exchange("/attachments/" + id, HttpMethod.DELETE, new HttpEntity<>(headers), Void.class);
    }

    private <T> ResponseEntity<T> upload(Long postId, String filename, byte[] bytes, Class<T> type) {
        return upload(postId, filename, bytes, type, user.id());
    }

    private <T> ResponseEntity<T> upload(Long postId, String filename, byte[] bytes, Class<T> type, Long userId) {
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return filename;
            }
        });
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Domain", DOMAIN);
        headers.set("X-User-Id", String.valueOf(userId));
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        return restTemplate.exchange("/posts/" + postId + "/attachments", HttpMethod.POST,
                new HttpEntity<>(body, headers), type);
    }

    /** A PNG signature followed by random bytes: the server never decodes, so this proves nothing is re-encoded. */
    private static byte[] png(int size) {
        byte[] bytes = new byte[size];
        new Random(size).nextBytes(bytes);
        System.arraycopy(PNG_SIGNATURE, 0, bytes, 0, PNG_SIGNATURE.length);
        return bytes;
    }

    private <T> ResponseEntity<T> send(HttpMethod method, String url, Object body, Class<T> type) {
        return send(method, url, body, type, DOMAIN);
    }

    private <T> ResponseEntity<T> send(HttpMethod method, String url, Object body, Class<T> type, String domain) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Domain", domain);
        return restTemplate.exchange(url, method, new HttpEntity<>(body, headers), type);
    }
}
