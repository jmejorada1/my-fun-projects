-- Seeds the diary/cya domain (docs/specs/diary-cya-ui-angular/spec.md §4.3).
-- Its resource categories are the contexts a person belongs to. No
-- post_type rows: an entry's categories and severity live in post.data,
-- so one revision captures the whole entry. Idempotent, like V17.
INSERT INTO domain (name, display_name) VALUES ('diary/cya', 'CYA Diary')
    ON CONFLICT (name) DO NOTHING;

INSERT INTO resource_category (name, display_name, domain_id) VALUES
    ('work', 'Work', (SELECT id FROM domain WHERE name = 'diary/cya')),
    ('family', 'Family', (SELECT id FROM domain WHERE name = 'diary/cya')),
    ('friends', 'Friends', (SELECT id FROM domain WHERE name = 'diary/cya')),
    ('other', 'Other', (SELECT id FROM domain WHERE name = 'diary/cya'))
    ON CONFLICT (domain_id, name) DO NOTHING;
