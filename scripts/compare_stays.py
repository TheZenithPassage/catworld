"""Compare private, unfiltered GET /api/stays responses from a 1.2 to 1.3 rehearsal."""

import argparse
import json
import sys
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from uuid import UUID


TIMES = ("startAt", "endAt", "cancelledAt")
AMOUNTS = ("retainedNightlyRate", "retainedTransferRate", "transferSuggestedAmount",
           "suggestedAmount", "agreedAmount", "totalPaid", "remainingAmount")
FINANCIAL = {*AMOUNTS, "pricingNumberOfNights", "paymentCondition", "payments", "transferWaived"}


def require(condition):
    if not condition:
        raise ValueError("Invalid stay export")


def amount(value):
    require(isinstance(value, str))
    result = Decimal(value)
    require(result.is_finite())
    return result


def booking(row, upgraded):
    require(isinstance(row, dict) and ("pricingNumberOfNights" in row) == upgraded)
    require(isinstance(row["catIds"], list) and row["catIds"])
    cats = {UUID(key) for key in row["catIds"]}
    require(len(cats) == len(row["catIds"]))
    fields = dict(catIds=cats, ownerId=UUID(row["ownerId"]))
    for field in TIMES:
        value = row[field]
        if field == "cancelledAt" and value is None:
            fields[field] = None
        else:
            require(isinstance(value, str) and "T" in value)
            fields[field] = datetime.fromisoformat(value)
            require(fields[field].tzinfo is None)
    if upgraded:
        require((row["status"] == "CANCELLED") == (fields["cancelledAt"] is not None))

    for field in ("arrivalTransferRequired", "departureTransferRequired", "transferWaived"):
        require(isinstance(row[field], bool))
        fields[field] = row[field]
    for field in AMOUNTS:
        fields[field] = amount(row[field]) if row[field] is not None else None
    fields["numberOfNights"] = row["numberOfNights"]
    # 1.2 used scheduled nights for pricing. The candidate can retain that basis separately.
    fields["pricingNumberOfNights"] = row["pricingNumberOfNights" if upgraded else "numberOfNights"]
    for field in ("numberOfNights", "pricingNumberOfNights"):
        require(type(fields[field]) is int)
    require(row["paymentCondition"] in ("FULL_PAYMENT", "PARTIAL_PAYMENT", "NO_PAYMENT"))
    fields["paymentCondition"] = row["paymentCondition"]
    require(isinstance(row["payments"], list))
    payments, history = {}, {}
    for payment in row["payments"]:
        key = UUID(payment["paymentId"])
        require(key not in payments and payment["state"] in ("ACTIVE", "ANNULLED"))
        payments[key] = (amount(payment["amount"]), date.fromisoformat(payment["paymentDate"]),
                         payment["state"])
        history[key] = (payment["registeredByUsername"], payment["registeredAt"],
                        payment["annulledByUsername"], payment["annulledAt"])
    fields["payments"] = payments
    fields["paymentHistory"] = history
    return fields


def load_stays(path, upgraded):
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    require(isinstance(rows, list))
    result = {}
    for row in rows:
        key = UUID(row["stayId"])
        require(key not in result)
        status = row["status"] if upgraded else None
        if upgraded:
            require(status in ("RESERVED", "CHECKED_IN", "CHECKED_OUT", "CANCELLED"))
        result[key] = (booking(row, upgraded), status)
    return result


def compare(before, after, expected, details):
    missing = before.keys() - after.keys()
    added = after.keys() - before.keys()
    print(f"Expected: {expected} | 1.2: {len(before)} | 1.3: {len(after)}")
    print(f"Missing: {len(missing)} | Unexpected: {len(added)}")
    if details:
        for key in sorted(missing | added):
            print(key, "missing" if key in missing else "unexpected")

    changed = financial = history = 0
    for key in sorted(before.keys() & after.keys()):
        old, _ = before[key]
        new, status = after[key]
        differences = [field for field in old if old[field] != new[field]]
        if not differences:
            continue
        changed += 1
        financial += bool(FINANCIAL.intersection(differences))
        history += "paymentHistory" in differences
        if details:
            print(key, status, ", ".join(differences))
            for field in TIMES:
                if field in differences:
                    print(f"  {field}  {old[field]} -> {new[field]}")
    print(f"Matched: {len(before) - len(missing)} | Changed stays: {changed}")
    print(f"Financial differences: {financial} | Payment history differences: {history}")
    if missing or added or changed or len(before) != expected:
        print("Review the differences against the booking records before switching.")
        return 1
    print("The compared booking fields match.")
    return 0


def main(args=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path, help="1.2 response")
    parser.add_argument("after", type=Path, help="1.3 response")
    parser.add_argument("--expected", type=int, required=True, help="stay count from the original backup")
    parser.add_argument("--details", action="store_true", help="include stay IDs, status and changed times")
    options = parser.parse_args(args)
    if options.expected < 1:
        parser.error("Use this check for populated installations only.")
    snapshots = []
    for version, path in (("1.2", options.before), ("1.3", options.after)):
        try:
            snapshots.append(load_stays(path, upgraded=version == "1.3"))
        except (OSError, ValueError, TypeError, KeyError, AttributeError, InvalidOperation):
            print(f"Cannot read the full {version} stay list. Check the version, fields and unique IDs.",
                  file=sys.stderr)
            return 2
    return compare(*snapshots, options.expected, options.details)


if __name__ == "__main__":
    sys.exit(main())
