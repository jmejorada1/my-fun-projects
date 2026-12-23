package com.jp.projects.posts.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.jp.projects.posts.dto.post.PostResponse;
import com.jp.projects.posts.dto.post.PostRevisionResponse;
import com.jp.projects.posts.dto.resource.ResourceCreateRequest;
import com.jp.projects.posts.dto.resource.ResourceResponse;
import com.jp.projects.posts.dto.user.AppUserCreateRequest;
import com.jp.projects.posts.dto.user.AppUserResponse;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.assertj.core.data.TemporalUnitOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** PATCH and revisions end to end, through real jsonb (spec §4.6 of the React diary). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureTestRestTemplate
@Testcontainers
class PostRevisionsIntegrationTest {

    private static final String DOMAIN = "imdb";
    /** Postgres keeps microseconds, and the revision and the post take their times a moment apart. */
    private static final TemporalUnitOffset CLOCK_SLACK = within(500, ChronoUnit.MILLIS);

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void schemaProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.hikari.schema", () -> "posts");
    }

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private JdbcTemplate jdbc;

    private AppUserResponse user;
    private ResourceResponse resource;

    @BeforeEach
    void seed() {
        long n = System.nanoTime();
        user = send(HttpMethod.POST, "/dev/users",
                new AppUserCreateRequest("rev-" + n, n + "@example.com", null, null, null), AppUserResponse.class)
                .getBody();
        resource = send(HttpMethod.POST, "/resources",
                new ResourceCreateRequest("tt-rev-" + n, "Revision Movie", 1L, null), ResourceResponse.class)
                .getBody();
    }

    @Test
    void editsLeaveEveryEarlierVersionBehind() {
        Map<String, Object> entry = entryData(3);
        PostResponse post = create("what happened", entry);
        assertThat(post.revision()).isEqualTo(1);

        // An IMDB-app-style PATCH: userId and bodyText only, so data is kept.
        PostResponse textEdit = patch(post.id(), Map.of("userId", user.id(), "bodyText", "what really happened"));
        assertThat(textEdit.revision()).isEqualTo(2);
        assertThat(textEdit.data()).isEqualTo(entry);
        assertThat(textEdit.updatedAt()).isAfter(post.updatedAt());

        Map<String, Object> edited = entryData(5);
        PostResponse dataEdit = patch(post.id(), update("what really happened", edited));
        assertThat(dataEdit.revision()).isEqualTo(3);
        assertThat(dataEdit.data()).isEqualTo(edited);

        List<PostRevisionResponse> revisions = revisions(post.id());
        assertThat(revisions).extracting(PostRevisionResponse::revisionNumber).containsExactly(2, 1);
        assertThat(revisions).extracting(PostRevisionResponse::bodyText)
                .containsExactly("what really happened", "what happened");
        assertThat(revisions.get(0).data()).isEqualTo(entry);
        // Each version is current from when it was saved until the edit that replaced it.
        assertThat(revisions.get(1).createdAt()).isCloseTo(post.updatedAt(), CLOCK_SLACK);
        assertThat(revisions.get(1).supersededAt()).isCloseTo(revisions.get(0).createdAt(), CLOCK_SLACK);
        assertThat(revisions.get(0).supersededAt()).isCloseTo(dataEdit.updatedAt(), CLOCK_SLACK);
    }

    @Test
    void savingTheSameDataAgainRecordsNothing() {
        PostResponse post = create("same", entryData(2));

        // Keys in another order, as a client may send them; jsonb doesn't keep the order either.
        Map<String, Object> reordered = new HashMap<>(entryData(2));
        PostResponse unchanged = patch(post.id(), update("same", reordered));

        assertThat(unchanged.revision()).isEqualTo(1);
        assertThat(revisions(post.id())).isEmpty();
    }

    @Test
    void emptyDataClearsIt() {
        PostResponse post = create("clear me", entryData(1));

        PostResponse cleared = patch(post.id(), update("clear me", Map.of()));

        assertThat(cleared.data()).isEmpty();
        assertThat(cleared.revision()).isEqualTo(2);
    }

    @Test
    void anotherDomainCantSeeTheRevisions() {
        PostResponse post = create("private", entryData(1));
        patch(post.id(), update("edited", entryData(1)));

        ResponseEntity<String> response = send(HttpMethod.GET, "/posts/" + post.id() + "/revisions", null,
                String.class, "imdb/standard");

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void dataOver32KbIsRejectedOnCreateAndPatch() {
        Map<String, Object> tooBig = Map.of("t", "a".repeat(32 * 1024));
        ResponseEntity<String> create = send(HttpMethod.POST, "/resources/" + resource.id() + "/posts",
                Map.of("userId", user.id(), "bodyText", "x", "data", tooBig), String.class);
        assertThat(create.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        PostResponse post = create("small", entryData(1));
        ResponseEntity<String> edit = send(HttpMethod.PATCH, "/posts/" + post.id(), update("small", tooBig),
                String.class);
        assertThat(edit.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(revisions(post.id())).isEmpty();
    }

    @Test
    void v20AppliesAfterV19AndExistingPostsStartAtRevision1() {
        List<String> versions = jdbc.queryForList(
                "SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank", String.class);
        assertThat(versions.indexOf("20")).isEqualTo(versions.indexOf("19") + 1);

        // As the mock-data loaders insert posts: plain SQL, no revision column.
        Long id = jdbc.queryForObject("""
                INSERT INTO post (resource_id, user_id, domain_id, body_text)
                VALUES (?, ?, (SELECT id FROM domain WHERE name = 'imdb'), 'loaded') RETURNING id""",
                Long.class, resource.id(), user.id());
        assertThat(jdbc.queryForObject("SELECT revision FROM post WHERE id = ?", Integer.class, id)).isEqualTo(1);
    }

    /** Diary-entry-shaped data: nested arrays, numbers, booleans and a null, as jsonb must round-trip. */
    private static Map<String, Object> entryData(int severity) {
        Map<String, Object> data = new HashMap<>();
        data.put("schemaVersion", 1);
        data.put("kind", "entry");
        data.put("occurredAt", "2026-11-20T14:30:00-05:00");
        data.put("severity", severity);
        data.put("categories", List.of("devalued", "ganged-up"));
        data.put("involvedIds", List.of(412, 9_000_000_000L));
        data.put("actionableFeedback", false);
        data.put("toldById", null);
        data.put("impact", "PR blocked for two days.");
        return data;
    }

    private Map<String, Object> update(String bodyText, Map<String, Object> data) {
        return Map.of("userId", user.id(), "bodyText", bodyText, "data", data);
    }

    private PostResponse create(String bodyText, Map<String, Object> data) {
        Map<String, Object> body = new HashMap<>(Map.of("userId", user.id(), "bodyText", bodyText));
        body.put("data", data);
        return send(HttpMethod.POST, "/resources/" + resource.id() + "/posts", body, PostResponse.class).getBody();
    }

    private PostResponse patch(Long postId, Map<String, Object> body) {
        ResponseEntity<PostResponse> response = send(HttpMethod.PATCH, "/posts/" + postId, body, PostResponse.class);
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        return response.getBody();
    }

    private List<PostRevisionResponse> revisions(Long postId) {
        return Arrays.asList(send(HttpMethod.GET, "/posts/" + postId + "/revisions", null,
                PostRevisionResponse[].class).getBody());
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
