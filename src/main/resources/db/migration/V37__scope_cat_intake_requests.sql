ALTER TABLE cat_intake_invitations
    ADD COLUMN explicit_requests BOOLEAN NOT NULL DEFAULT FALSE;
