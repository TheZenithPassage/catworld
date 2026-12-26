-- Keep the recorded basis of an existing agreement when its schedule reads
-- back with a different night count. Never infer or shift either boundary.
UPDATE stays s
JOIN stay_pricing_decisions d ON d.stay_id = s.id
-- A tie for latest is ambiguous. A missing or replaced rate is not evidence.
LEFT JOIN stay_pricing_decisions competing
    ON competing.stay_id = d.stay_id AND competing.id <> d.id AND competing.decided_at >= d.decided_at
SET s.retained_pricing_nights = d.new_number_of_nights
WHERE competing.id IS NULL
  AND s.retained_pricing_nights IS NULL
  AND NOT s.quote_price_captured
  AND s.agreed_amount IS NOT NULL
  AND s.retained_nightly_rate = d.retained_nightly_rate
  AND d.new_number_of_nights <> DATEDIFF(s.end_at, s.start_at);
