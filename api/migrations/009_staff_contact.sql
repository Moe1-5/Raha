ALTER TABLE users ADD COLUMN full_name text;
ALTER TABLE users ADD COLUMN phone text;
ALTER TABLE users ADD CONSTRAINT users_full_name_length CHECK (full_name IS NULL OR char_length(full_name) BETWEEN 2 AND 150);
ALTER TABLE users ADD CONSTRAINT users_phone_length CHECK (phone IS NULL OR char_length(phone) BETWEEN 5 AND 40);
