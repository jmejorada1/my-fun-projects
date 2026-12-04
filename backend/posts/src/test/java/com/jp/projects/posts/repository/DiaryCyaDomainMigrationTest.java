package com.jp.projects.posts.repository;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
class DiaryCyaDomainMigrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @DynamicPropertySource
    static void schemaProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.hikari.schema", () -> "posts");
    }

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void v19AppliesRightAfterV18() {
        List<String> versions = jdbc.queryForList(
                "SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank", String.class);

        assertThat(versions).containsSubsequence("18", "19");
        assertThat(versions.indexOf("19")).isEqualTo(versions.indexOf("18") + 1);
    }

    @Test
    void seedsTheDomainWithItsDisplayName() {
        String displayName = jdbc.queryForObject(
                "SELECT display_name FROM domain WHERE name = 'diary/cya'", String.class);

        assertThat(displayName).isEqualTo("CYA Diary");
    }

    @Test
    void seedsTheFourContextsAsResourceCategories() {
        List<String> categories = jdbc.queryForList("""
                SELECT rc.name FROM resource_category rc JOIN domain d ON d.id = rc.domain_id
                WHERE d.name = 'diary/cya' ORDER BY rc.name""", String.class);

        assertThat(categories).containsExactly("family", "friends", "other", "work");
    }

    @Test
    void seedsNoPostTypes() {
        Integer postTypes = jdbc.queryForObject("""
                SELECT count(*) FROM post_type pt JOIN domain d ON d.id = pt.domain_id
                WHERE d.name = 'diary/cya'""", Integer.class);

        assertThat(postTypes).isZero();
    }
}
