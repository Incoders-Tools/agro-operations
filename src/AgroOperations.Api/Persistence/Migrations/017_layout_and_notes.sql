-- Additive per-user layout choices and engineer note answers. Runs after 001 and 003-016 in one transaction.
-- Every statement is safe to rerun and keeps existing rows.

-- Layout choices of the identity (create panel shown or hidden, list or cards view), keyed by section:
-- {"panels": {"<section>": "shown"|"hidden"}, "views": {"<section>": "list"|"cards"}}. Saved last-write-wins, apart from the
-- revision-guarded theme, so existing rows read an empty object.
ALTER TABLE user_preferences
    ADD COLUMN IF NOT EXISTS layout jsonb NOT NULL DEFAULT '{}'::jsonb
        CONSTRAINT user_preferences_layout_check CHECK (jsonb_typeof(layout) = 'object');

-- Answers the engineers leave on an open question of the demo, append-only. The author is the session identity: its email in
-- lower case and the name resolved when the answer was written (account, staff member or the email's local part).
CREATE TABLE IF NOT EXISTS engineer_note_answer (
    id uuid PRIMARY KEY,
    question_key text NOT NULL CHECK (length(btrim(question_key)) > 0 AND length(question_key) <= 64),
    body text NOT NULL CHECK (length(btrim(body)) > 0 AND length(body) <= 2000),
    author_email text NOT NULL CHECK (length(btrim(author_email)) > 0 AND author_email = lower(author_email)),
    author_name text NOT NULL CHECK (length(btrim(author_name)) > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS engineer_note_answer_question_idx ON engineer_note_answer (question_key, created_at);
