-- Older stays can have a recorded price for a different number of nights
-- than the schedule now shows. Keep that evidence without changing dates.
UPDATE stays s
SET retained_pricing_nights = (
    SELECT d.new_number_of_nights
    FROM stay_pricing_decisions d
    WHERE d.stay_id = s.id
      AND (d.retained_nightly_rate = s.retained_nightly_rate
           OR (d.retained_nightly_rate IS NULL AND s.retained_nightly_rate IS NULL))
      AND d.new_number_of_nights <> TIMESTAMPDIFF(DAY, CAST(s.start_at AS DATE), CAST(s.end_at AS DATE))
      -- A later decision supersedes this one. A tie is ambiguous.
      AND NOT EXISTS (
          SELECT 1 FROM stay_pricing_decisions other_decision
          WHERE other_decision.stay_id = d.stay_id
            AND other_decision.id <> d.id
            AND other_decision.decided_at >= d.decided_at
      )
)
WHERE s.retained_pricing_nights IS NULL
  AND NOT s.quote_price_captured
  AND (s.agreed_amount IS NOT NULL
       OR (s.price_pending AND EXISTS (
           SELECT 1 FROM stay_agreed_amount_corrections c
           WHERE c.stay_id = s.id AND c.previous_agreed_amount IS NOT NULL
       )));
