-- Role-aware profile details required for gender-matched dashboard imagery.
ALTER TABLE accounts ADD COLUMN first_name TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN phone TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN gender TEXT NOT NULL DEFAULT 'unspecified' CHECK(gender IN ('male','female','unspecified'));
CREATE INDEX accounts_role_gender_idx ON accounts(role,gender);
