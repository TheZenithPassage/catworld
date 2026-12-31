CREATE TABLE staff_recovery_emails (
    account_id BINARY(16) NOT NULL,
    verified_email VARCHAR(254),
    pending_email VARCHAR(254),
    pending_token_hash VARCHAR(64),
    pending_account_version VARCHAR(64),
    pending_generation BINARY(16),
    pending_expires_at DATETIME(6),
    next_send_at DATETIME(6),
    PRIMARY KEY (account_id),
    CONSTRAINT uq_staff_recovery_pending_hash UNIQUE (pending_token_hash),
    CONSTRAINT fk_staff_recovery_email_account FOREIGN KEY (account_id)
        REFERENCES user_accounts (id) ON DELETE CASCADE
);
