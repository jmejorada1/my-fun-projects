-- Edit history (docs/specs/diary-cya-ui-react/spec.md §4.6). An edit that
-- changes a post's body_text or data first copies the current version here.
-- Rows are never updated or deleted. Existing posts start at revision 1.
ALTER TABLE post ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;

CREATE SEQUENCE post_revision_id_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE post_revision (
    id               BIGINT PRIMARY KEY DEFAULT nextval('post_revision_id_seq'),
    post_id          BIGINT NOT NULL,
    domain_id        BIGINT NOT NULL,
    revision_number  INTEGER NOT NULL,
    body_text        TEXT NOT NULL,
    data             JSONB,
    -- When this version became current, and when an edit replaced it.
    created_at       TIMESTAMPTZ NOT NULL,
    superseded_at    TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_post_revision_number UNIQUE (post_id, revision_number),
    -- Derived, DB-enforced: a revision's domain is its post's (design-spec.md §4.3).
    CONSTRAINT fk_post_revision_post_same_domain
        FOREIGN KEY (post_id, domain_id) REFERENCES post (id, domain_id)
);
ALTER SEQUENCE post_revision_id_seq OWNED BY post_revision.id;
