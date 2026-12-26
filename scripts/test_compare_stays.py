"""Exercise the offline rehearsal with synthetic API responses."""

import json
import unittest
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import UUID

from compare_stays import main


def key(n):
    return str(UUID(int=n))


def stay(n):
    return dict(
        stayId=key(n), ownerId=key(30), catIds=[key(40), key(41)],
        startAt="2027-01-03T00:15:00", endAt="2027-01-12T23:45:00",
        numberOfNights=9, cancelledAt=None, notes="private note", ownerName="private name",
        arrivalTransferRequired=True, departureTransferRequired=False, transferWaived=False,
        retainedTransferRate="5000", transferSuggestedAmount="5000", retainedNightlyRate="10000",
        suggestedAmount="95000", agreedAmount="94000", totalPaid="25000",
        remainingAmount="69000", paymentCondition="PARTIAL_PAYMENT",
        payments=[dict(paymentId=key(100 + n), amount="25000", paymentDate="2027-01-02",
                       state="ACTIVE", note="private receipt",
                       registeredByUsername="private operator", registeredAt="2027-01-02T09:30:00Z",
                       annulledByUsername=None, annulledAt=None)],
    )


def candidate(n):
    return dict(stay(n), status="RESERVED", pricingNumberOfNights=9)


class UpgradeTest(unittest.TestCase):
    def compare(self, before, after, code, count=1, details=False):
        with TemporaryDirectory() as folder:
            inputs = [Path(folder, f"{i}.json") for i in range(2)]
            for path, data in zip(inputs, (before, after)):
                path.write_text(json.dumps(data), encoding="utf-8")
            output = StringIO()
            args = [*map(str, inputs), "--expected", str(count)]
            if details:
                args.append("--details")
            with redirect_stdout(output), redirect_stderr(output):
                self.assertEqual(main(args), code, output.getvalue())
            for value in ("private", "94000", key(30)):
                self.assertNotIn(value, output.getvalue())
            if not details:
                self.assertNotIn(key(1), output.getvalue())
            return output.getvalue()

    def test_compare_by_identity_and_exact_value(self):
        new = candidate(1)
        new["catIds"].reverse()
        new["totalPaid"] = "25000.00"
        self.compare([stay(1), stay(2)], [candidate(2), new], 0, count=2)

    def test_crossing_midnight_does_not_change_the_documented_agreement(self):
        new = dict(candidate(1), endAt="2027-01-13T00:45:00", numberOfNights=10)
        output = self.compare([stay(1)], [new], 1, details=True)
        for label in (key(1), "RESERVED", "2027-01-12", "2027-01-13", "numberOfNights"):
            self.assertIn(label, output)
        self.assertNotIn("pricingNumberOfNights", output)
        self.assertIn("Financial differences: 0", output)

    def test_equal_totals_do_not_hide_payment_or_agreement_changes(self):
        new = dict(candidate(1), pricingNumberOfNights=10)
        new["payments"][0].update(state="ANNULLED", annulledByUsername="private staff",
                                   annulledAt="2027-01-02T10:00:00Z")
        output = self.compare([stay(1)], [new], 1, details=True)
        for label in ("pricingNumberOfNights", "payments", "Financial differences: 1"):
            self.assertIn(label, output)

    def test_receipt_history_changes_are_reported_without_identifying_the_operator(self):
        for field in ("registeredByUsername", "registeredAt", "annulledByUsername", "annulledAt"):
            old, new = stay(1), candidate(1)
            for record in (old, new):
                record["payments"][0].update(state="ANNULLED", annulledByUsername="private staff",
                                              annulledAt="2027-01-02T10:00:00Z")
            new["payments"][0][field] = "2027-01-02T09:55:00Z" if field.endswith("At") else "private user"
            with self.subTest(field=field):
                self.assertIn("paymentHistory", self.compare([old], [new], 1, details=True))

    def test_count_collisions_do_not_hide_a_replaced_or_missing_stay(self):
        output = self.compare([stay(1)], [candidate(2)], 1)
        self.assertIn("Missing: 1", output)
        self.assertIn("Unexpected: 1", output)
        self.compare([stay(1)], [], 1)
        self.compare([stay(1)], [candidate(1)], 1, count=2)

    def test_incomplete_or_wrong_inputs_never_pass(self):
        invalid = candidate(1)
        invalid.pop("remainingAmount")
        for after in ([invalid], [stay(1)], [candidate(1), candidate(1)],
                      {"items": [candidate(1)]}, [dict(candidate(1), totalPaid="NaN")]):
            with self.subTest(after=type(after).__name__):
                self.compare([stay(1)], after, 2)
        self.compare([candidate(1)], [candidate(1)], 2)
