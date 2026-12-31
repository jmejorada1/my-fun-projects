package com.jp.projects.posts.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.jp.projects.posts.config.JpaAuditingConfig;
import com.jp.projects.posts.entity.PostAttachment;
import com.jp.projects.posts.repository.PostAttachmentRepository.AttachmentMetadata;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.Random;
import org.hibernate.Session;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
@Import(JpaAuditingConfig.class)
class PostAttachmentRepositoryTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void schemaProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.hikari.schema", () -> "posts");
    }

    @Autowired
    private PostAttachmentRepository repository;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private EntityManager entityManager;

    private long domainId;
    private long userId;
    private long postId;

    @BeforeEach
    void seed() {
        long n = System.nanoTime();
        domainId = jdbc.queryForObject("SELECT id FROM domain WHERE name = 'diary/cya'", Long.class);
        userId = jdbc.queryForObject("INSERT INTO app_user (username, email, domain_id) VALUES (?, ?, ?) RETURNING id",
                Long.class, "att-" + n, n + "@example.com", domainId);
        long categoryId = jdbc.queryForObject(
                "SELECT id FROM resource_category WHERE domain_id = ? AND name = 'work'", Long.class, domainId);
        long resourceId = jdbc.queryForObject("""
                INSERT INTO resource (name, display_name, category_id, domain_id)
                VALUES (?, 'Someone', ?, ?) RETURNING id""", Long.class, "att-" + (n % 1_000_000_000L), categoryId, domainId);
        postId = jdbc.queryForObject(
                "INSERT INTO post (resource_id, user_id, domain_id, body_text) VALUES (?, ?, ?, 'x') RETURNING id",
                Long.class, resourceId, userId, domainId);
    }

    @Test
    void v21AppliesRightAfterV20() {
        List<String> versions = jdbc.queryForList(
                "SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank", String.class);

        assertThat(versions.indexOf("21")).isEqualTo(versions.indexOf("20") + 1);
    }

    @Test
    void storesTheBytesExactlyAsGiven_inABytea() {
        byte[] bytes = randomBytes(300_000);
        Long id = repository.saveAndFlush(attachment(bytes)).getId();
        entityManager.clear();

        assertThat(repository.findContent(id, domainId).orElseThrow().getContent()).isEqualTo(bytes);
        assertThat(jdbc.queryForObject("SELECT pg_typeof(content)::text FROM post_attachment WHERE id = ?",
                String.class, id)).isEqualTo("bytea");
        assertThat(jdbc.queryForObject("SELECT content FROM post_attachment WHERE id = ?", byte[].class, id))
                .isEqualTo(bytes);
    }

    @Test
    void listingNeverLoadsTheContent() {
        repository.saveAndFlush(attachment(randomBytes(1_000)));
        entityManager.clear();

        List<AttachmentMetadata> byPost = repository.findMetadataByPost(postId, domainId);
        List<AttachmentMetadata> byUser = repository.findMetadataByUser(userId, domainId, PageRequest.of(0, 20))
                .getContent();

        assertThat(byPost).hasSize(1);
        assertThat(byUser).hasSize(1);
        assertThat(byPost.getFirst().getSizeBytes()).isEqualTo(1_000);
        // A projection isn't a managed entity: had a PostAttachment (and its bytes) been loaded, it would count.
        assertThat(entityManager.unwrap(Session.class).getStatistics().getEntityCount()).isZero();
    }

    @Test
    void listingsSkipDeletedAttachmentsAndThoseOfDeletedPosts() {
        Long kept = repository.saveAndFlush(attachment(randomBytes(10))).getId();
        Long removed = repository.saveAndFlush(attachment(randomBytes(10))).getId();
        repository.softDelete(removed);

        assertThat(repository.findMetadataByPost(postId, domainId)).extracting(AttachmentMetadata::getId)
                .containsExactly(kept);
        assertThat(repository.findContent(removed, domainId)).isEmpty();
        assertThat(repository.countByPostIdAndDomainIdAndDeletedAtIsNull(postId, domainId)).isEqualTo(1);

        jdbc.update("UPDATE post SET deleted_at = now() WHERE id = ?", postId);

        assertThat(repository.findMetadataByUser(userId, domainId, PageRequest.of(0, 20))).isEmpty();
        assertThat(repository.findContent(kept, domainId)).isEmpty();
        assertThat(repository.findMetadata(kept, domainId)).isEmpty();
    }

    @Test
    void anotherDomainFindsNothing() {
        Long id = repository.saveAndFlush(attachment(randomBytes(10))).getId();
        long otherDomain = jdbc.queryForObject("SELECT id FROM domain WHERE name = 'imdb'", Long.class);

        assertThat(repository.findContent(id, otherDomain)).isEmpty();
        assertThat(repository.findMetadata(id, otherDomain)).isEmpty();
        assertThat(repository.findMetadataByPost(postId, otherDomain)).isEmpty();
    }

    @Test
    void theDatabaseRejectsASizeThatDoesntMatchTheBytes() {
        PostAttachment wrongSize = PostAttachment.builder()
                .postId(postId).domainId(domainId).userId(userId).originalFilename("a.png")
                .contentType("image/png").sizeBytes(99).sha256("0".repeat(64)).content(randomBytes(10)).build();

        assertThatThrownBy(() -> repository.saveAndFlush(wrongSize))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private PostAttachment attachment(byte[] bytes) {
        return PostAttachment.builder()
                .postId(postId)
                .domainId(domainId)
                .userId(userId)
                .originalFilename("shot.png")
                .contentType("image/png")
                .sizeBytes(bytes.length)
                .sha256("0".repeat(64))
                .content(bytes)
                .build();
    }

    private static byte[] randomBytes(int size) {
        byte[] bytes = new byte[size];
        new Random(size).nextBytes(bytes);
        return bytes;
    }
}
