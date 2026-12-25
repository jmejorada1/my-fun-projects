-- Screenshots attached to a post, stored byte for byte with their SHA-256
-- (docs/specs/diary-cya-ui-react/spec.md §4.5). Rows are soft-deleted, never
-- updated otherwise.
CREATE SEQUENCE post_attachment_id_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE post_attachment (
    id                 BIGINT PRIMARY KEY DEFAULT nextval('post_attachment_id_seq'),
    post_id            BIGINT NOT NULL,
    domain_id          BIGINT NOT NULL,
    user_id            BIGINT NOT NULL,
    original_filename  VARCHAR(255) NOT NULL,
    content_type       VARCHAR(64) NOT NULL,
    size_bytes         INTEGER NOT NULL,
    sha256             CHAR(64) NOT NULL,
    content            BYTEA NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at         TIMESTAMPTZ,
    -- Derived, DB-enforced: an attachment's domain is its post's and its
    -- uploader's (design-spec.md §4.3).
    CONSTRAINT fk_post_attachment_post_same_domain
        FOREIGN KEY (post_id, domain_id) REFERENCES post (id, domain_id),
    CONSTRAINT fk_post_attachment_user_same_domain
        FOREIGN KEY (user_id, domain_id) REFERENCES app_user (id, domain_id),
    CONSTRAINT ck_post_attachment_size CHECK (size_bytes > 0 AND size_bytes = octet_length(content)),
    CONSTRAINT ck_post_attachment_sha256 CHECK (sha256 ~ '^[0-9a-f]{64}$')
);
ALTER SEQUENCE post_attachment_id_seq OWNED BY post_attachment.id;

CREATE INDEX idx_post_attachment_post_id ON post_attachment (post_id);
CREATE INDEX idx_post_attachment_domain_user ON post_attachment (domain_id, user_id);
