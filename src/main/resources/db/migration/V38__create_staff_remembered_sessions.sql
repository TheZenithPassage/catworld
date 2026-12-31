CREATE TABLE staff_remembered_sessions (
    token_hash VARCHAR(64) NOT NULL,
    account_id BINARY(16) NOT NULL,
    account_version VARCHAR(64) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (token_hash),
    CONSTRAINT fk_staff_remembered_session_account FOREIGN KEY (account_id)
        REFERENCES user_accounts (id) ON DELETE CASCADE
);

CREATE INDEX idx_staff_remembered_session_expiry ON staff_remembered_sessions (expires_at);
