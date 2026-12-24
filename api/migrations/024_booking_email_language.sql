-- Older integrations without a language retain English; the website submits its locale.
ALTER TABLE checkout_sessions ADD COLUMN email_language text NOT NULL DEFAULT 'en'
  CHECK (email_language IN ('ar','en','tr'));
