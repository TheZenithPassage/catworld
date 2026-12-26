ALTER TABLE nightly_reference_rates
    ADD COLUMN effective_from DATE DEFAULT '1000-01-01' NOT NULL;

ALTER TABLE nightly_reference_rates DROP PRIMARY KEY;
ALTER TABLE nightly_reference_rates ADD PRIMARY KEY (effective_from, category);

ALTER TABLE nightly_reference_rate_changes
    ADD COLUMN effective_from DATE DEFAULT '1000-01-01' NOT NULL;
