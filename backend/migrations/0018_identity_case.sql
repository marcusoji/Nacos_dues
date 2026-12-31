-- Emails are stored lowercase and matric numbers uppercase. The expression indexes
-- make the rules case-insensitive even for rows created before this migration.
UPDATE users SET email=lower(trim(email)) WHERE email<>lower(trim(email));
UPDATE users SET matric=upper(trim(matric)) WHERE matric IS NOT NULL AND matric<>upper(trim(matric));

CREATE UNIQUE INDEX IF NOT EXISTS users_email_nocase ON users(lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_matric_nocase ON users(upper(matric)) WHERE matric IS NOT NULL;
