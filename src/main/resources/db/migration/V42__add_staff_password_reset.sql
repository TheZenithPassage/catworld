CREATE TABLE staff_password_resets (
    account_id BINARY(16) NOT NULL,
    token_hash VARCHAR(64) NOT NULL,
    account_version VARCHAR(64) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    next_send_at DATETIME(6) NOT NULL,
    PRIMARY KEY (account_id),
    CONSTRAINT uq_staff_password_reset_hash UNIQUE (token_hash),
    CONSTRAINT fk_staff_password_reset_account FOREIGN KEY (account_id)
        REFERENCES user_accounts (id) ON DELETE CASCADE
);
