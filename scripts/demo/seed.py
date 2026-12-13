#!/usr/bin/env python3
"""Write the fictional CatWorld fixtures as a MySQL transaction for a fresh demo database."""

import argparse
import base64
import hashlib
import json
import random
import subprocess
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from pathlib import Path
from uuid import UUID, uuid5

import fixture_text as text


OWNER_COUNT = 360
HISTORY_DAYS = 6 * 365
HISTORICAL_CAPACITY = 24
RABIES = "lastRabiesDate"
TRIPLE_FELINE = "lastTripleFelineDate"
VACCINE_LABELS = {RABIES: "Antirrábica", TRIPLE_FELINE: "Triple felina"}
EVIDENCE_PAGES = {
    "register": ("Registro de vacunas", "Dosis asentadas en el registro", None),
    "cover": ("Libreta sanitaria", "Identificación de la libreta del paciente", None),
    "rabies": ("Constancia antirrábica", "Comprobante de aplicación", RABIES),
    "triple": ("Constancia de triple felina", "Comprobante de aplicación", TRIPLE_FELINE),
    "lots": ("Etiquetas de vacunas", "Lotes asentados en la libreta", None),
    "validation": ("Validación veterinaria", "Constancia revisada por el consultorio", None),
}
NIGHTLY_RATES = {
    "ONE_CAT": 27_000,
    "ONE_CAT_7_TO_14": 24_000,
    "ONE_CAT_15_TO_29": 22_000,
    "ONE_CAT_30_PLUS": 17_000,
    "TWO_CATS": 30_000,
    "THREE_PLUS_CATS": 35_000,
}
TRANSFER_RATE = 15_000
LITTER_RATE = 1_000

# The Flyway standard breeds already exist in an empty demo schema.
STANDARD_BREEDS = {
    "Común": UUID("750a75af-c2e2-4440-b809-ef5482b668ed"),
    "Siamés": UUID("d58827db-0efe-488f-84b3-93e7ad1d9a8a"),
    "Persa": UUID("d63de50e-a9cf-464b-93a1-5ac31395b4a6"),
}
NAMESPACE = UUID("84eb3e02-dbb9-5699-ae7e-3e68ee3d481e")

PHOTO_LOOKS = (
    ("Naranja atigrado", "Pelo corto"), ("Gris atigrado", "Pelo corto"),
    ("Negro y blanco", "Pelo corto"), ("Tricolor", "Pelo corto"),
    ("Gris", "Pelo corto"), ("Crema", "Pelo largo"),
    ("Negro", "Pelo corto"), ("Blanco y marrón", "Pelo corto"),
)


class SeedError(Exception):
    pass


@dataclass(frozen=True)
class SqlVariable:
    name: str


ACTOR = SqlVariable("demo_actor")


def fixture_id(kind, index):
    return uuid5(NAMESPACE, f"{kind}:{index}")


def utc(local_timestamp):
    # Demo business dates are in America/Argentina/Buenos_Aires (UTC-03).
    # Stay boundaries use local DATETIME, whereas audit and movement timestamps are UTC.
    return local_timestamp + timedelta(hours=3)


def at(day, hour, minute=0):
    return datetime.combine(day, time(hour, minute))


def json_text(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def sql_value(value):
    if value is None:
        return "NULL"
    if isinstance(value, SqlVariable):
        return f"@{value.name}"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, UUID):
        return f"X'{value.hex}'"
    if isinstance(value, bytes):
        return f"X'{value.hex()}'"
    if isinstance(value, datetime):
        value = value.isoformat(sep=" ")
    elif isinstance(value, date):
        value = value.isoformat()
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    if isinstance(value, (int, Decimal)):
        return str(value)
    raise TypeError(f"Unsupported SQL fixture value: {type(value).__name__}")


class FixtureRows:
    TABLE_ORDER = (
        "cat_profile_options", "food_brands", "food_varieties", "vets", "owners", "cats", "cat_photos",
        "cat_informational_photos", "nightly_reference_rates", "nightly_reference_rate_changes",
        "stays", "stay_cat", "stay_actual_movements", "sensitive_stay_contexts",
        "sensitive_stay_context_cats", "stay_pricing_decisions", "stay_payments", "stay_payment_annulments",
        "stay_payment_edits", "cat_intake_invitations", "cat_intake_reviews", "cat_intake_photos",
        "operations_tasks", "operations_task_transitions",
    )

    def __init__(self):
        self.tables = {}

    def add(self, table, **values):
        columns = tuple(values)
        table_columns, rows = self.tables.setdefault(table, (columns, []))
        if columns != table_columns:
            raise SeedError(f"Inconsistent fixture columns for {table}.")
        rows.append(tuple(values.values()))

    def write(self, output):
        # Audit snapshots are generated with several different types of fixtures.
        # Insert each table in foreign-key order.
        for name in self.TABLE_ORDER:
            columns, rows = self.tables.get(name, ((), ()))
            heading = f"INSERT INTO {name} ({', '.join(columns)}) VALUES\n"
            for start in range(0, len(rows), 200):
                output.write(heading)
                batch = rows[start:start + 200]
                output.write(",\n".join(
                    "(" + ", ".join(map(sql_value, row)) + ")" for row in batch
                ))
                output.write(";\n")


@dataclass(frozen=True)
class CatalogEntry:
    id: UUID
    name: str


@dataclass(frozen=True)
class Photo:
    variable: SqlVariable
    content: bytes
    width: int
    height: int

    @property
    def sha256(self):
        return hashlib.sha256(self.content).hexdigest()


def load_photo(path, variable):
    data = path.read_bytes()
    if not data.startswith(b"\xff\xd8"):
        raise SeedError(f"{path.name} is not a JPEG.")
    offset = 2
    while offset + 9 <= len(data) and data[offset] == 0xff:
        marker = data[offset + 1]
        if marker == 0xff:
            offset += 1
            continue
        size = int.from_bytes(data[offset + 2:offset + 4], "big")
        if size < 2 or offset + 2 + size > len(data):
            break
        if marker in {0xc0, 0xc1, 0xc2} and size >= 7:
            height = int.from_bytes(data[offset + 5:offset + 7], "big")
            width = int.from_bytes(data[offset + 7:offset + 9], "big")
            if 0 < width <= 1600 and 0 < height <= 1600:
                return Photo(SqlVariable(variable), data, width, height)
            break
        offset += 2 + size
    raise SeedError(f"{path.name} must be a JPEG no larger than 1600 × 1600.")


def load_photos():
    directory = Path(__file__).resolve().parent / "photos"
    pairs = []
    for index in range(1, len(PHOTO_LOOKS) + 1):
        portraits = list(directory.glob(f"{index:02d}-*-a-portrait.jpg"))
        gallery = list(directory.glob(f"{index:02d}-*-b-gallery.jpg"))
        if len(portraits) != 1 or len(gallery) != 1:
            raise SeedError(f"Expected one portrait and one gallery asset for pair {index:02d}.")
        pairs.append((
            load_photo(portraits[0], f"demo_portrait_{index}"),
            load_photo(gallery[0], f"demo_gallery_{index}"),
        ))
    return pairs


def catalog(rows):
    option_groups = {
        "breed": text.ADDITIONAL_BREEDS, "coat": text.COATS, "color": text.COLORS + ("Blanco y marrón",),
        "litterDetail": text.LITTER_TYPES, "lastInternalDewormerName": text.DEWORMERS,
        "lastExternalDewormerName": text.FLEA_TREATMENTS,
    }
    options = {}
    for category, names in option_groups.items():
        options[category] = {}
        for name in names:
            entry = CatalogEntry(fixture_id(category, name), name)
            rows.add("cat_profile_options", id=entry.id, category=category, name=name,
                     normalized_key=name.lower().encode("utf-8"))
            options[category][name] = entry
    options["breed"].update((name, CatalogEntry(key, name)) for name, key in STANDARD_BREEDS.items())

    brands = [CatalogEntry(fixture_id("food-brand", name), name) for name in text.FOOD_BRANDS]
    for brand in brands:
        rows.add("food_brands", id=brand.id, name=brand.name, normalized_key=brand.name.lower().encode("utf-8"))
    varieties = {}
    for index, brand in enumerate(brands):
        varieties[brand.id] = []
        for name in text.FOOD_VARIETIES[index % len(text.FOOD_VARIETIES)]:
            variety = CatalogEntry(fixture_id("food-variety", f"{brand.name}:{name}"), name)
            rows.add("food_varieties", id=variety.id, brand_id=brand.id, name=name,
                     normalized_key=name.lower().encode("utf-8"))
            varieties[brand.id].append(variety)
    return options, brands, varieties


@dataclass(frozen=True)
class Owner:
    index: int
    id: UUID
    name: str
    registered_on: date
    cats: list


@dataclass(frozen=True)
class Cat:
    id: UUID
    name: str
    litter: str
    vaccines: dict


def previous_anniversary(day):
    try:
        return day.replace(year=day.year - 1)
    except ValueError:
        return day.replace(year=day.year - 1, day=28)


def add_households(rows, today, rng, options, brands, varieties, photos):
    opened = today - timedelta(days=HISTORY_DAYS)
    vet_ids = []
    for index, name in enumerate(text.VET_NAMES):
        vet_id = fixture_id("vet", index)
        vet_ids.append(vet_id)
        created_at = utc(at(opened - timedelta(days=21 - index), 10))
        prefix = "Consultorio" if index % 3 == 0 else "Veterinaria"
        rows.add("vets", id=vet_id, name=f"{prefix} {name}",
                 phone_number=f"+54 11 0000-{2000 + index}", registration_number=f"DEMO-{index + 1:03}",
                 notes="Atiende con turno." if index % 4 == 0 else None,
                 created_at=created_at, updated_at=created_at, created_by_id=ACTOR)

    named = dict(text.HOUSEHOLDS)
    extra_names = [f"{first} {last}" for first in text.GIVEN_NAMES for last in text.SURNAMES
                   if f"{first} {last}" not in named]
    names = [*named, *rng.sample(extra_names, OWNER_COUNT - len(named))]
    portrait_indices = {"Caléndula": 7, "Chispa": 0, "Selva": 1, "Yuyo": 4, "Miga": 3}
    named_females = {*text.CAT_NAMES["FEMALE"], "Caléndula"}
    owners = []
    for index, name in enumerate(names):
        if index < len(named):
            # Two households recently sent their new-cat forms.
            age = rng.randint(8, 24) if index in {20, 21} else rng.randint(90, 1800)
            registered_on = today - timedelta(days=age)
            cat_names = named[name]
        else:
            age = round(rng.triangular(30, HISTORY_DAYS - 12, 700)) if rng.random() < 0.84 else (
                rng.randint(4 * 365, HISTORY_DAYS - 12)
            )
            registered_on = opened if index == len(named) else today - timedelta(days=age)
            cat_names = (None,) * rng.choices((1, 2, 3, 4), (64, 28, 7, 1))[0]
        owner = Owner(index, fixture_id("owner", index), name, registered_on, [])
        owners.append(owner)
        created_at = utc(at(registered_on, 10, index % 60))
        has_secondary_phone = rng.random() < 0.13
        rows.add("owners", id=owner.id, full_name=name, primary_phone=f"+54 11 0000-{1000 + index}",
                 secondary_phone=f"+54 11 0000-{5000 + index}" if has_secondary_phone else None,
                 secondary_phone_name="Otro contacto del hogar" if has_secondary_phone else None,
                 notes="Prefiere coordinar la entrega por la tarde." if rng.random() < 0.11 else None,
                 created_at=created_at, updated_at=created_at, created_by_id=ACTOR)

        for member, cat_name in enumerate(cat_names):
            sex = ("FEMALE" if cat_name in named_females else "MALE") if cat_name else rng.choice(("FEMALE", "MALE"))
            name_pool = [name for name in text.CAT_NAMES[sex] if all(cat.name != name for cat in owner.cats)]
            cat_name = cat_name or rng.choice(name_pool)
            photo_index = portrait_indices.get(cat_name) if index < len(named) else None
            breed_name = "Común" if photo_index is not None else rng.choices(
                ("Común", "Siamés", "Persa", "Ragdoll", "Maine Coon"), (92, 4, 2, 1, 1)
            )[0]
            color_name, coat_name = (rng.choice(text.COLORS), rng.choice(text.COATS)) if photo_index is None else (
                PHOTO_LOOKS[photo_index]
            )
            if cat_name == "Amapola" and index == 4:
                color_name, coat_name = PHOTO_LOOKS[2]
                breed_name = "Común"
            breed = options["breed"][breed_name]
            coat = options["coat"][coat_name]
            color = options["color"][color_name]
            brand = rng.choice(brands)
            variety = rng.choice(varieties[brand.id])
            litter = rng.choices(("OWN", "SHARED"), (68, 32))[0]
            litter_type = rng.choice(list(options["litterDetail"].values())) if litter == "OWN" else None
            internal = rng.choice(list(options["lastInternalDewormerName"].values()))
            external = rng.choice(list(options["lastExternalDewormerName"].values()))
            birthday = registered_on - timedelta(days=rng.randint(240, 10 * 365))
            exact_birth = rng.random() < 0.71

            # Returning clients have exchanged their latest vaccine dates. Less recent profiles
            # retain the older doses already on file.
            dose_base = today if index < len(named) else today - timedelta(days=max(0, age - 240) // 3)
            vaccines = {
                RABIES: max(birthday + timedelta(days=105), dose_base - timedelta(days=rng.randint(14, 242))),
                TRIPLE_FELINE: max(birthday + timedelta(days=70), dose_base - timedelta(days=rng.randint(14, 242))),
            }
            if index >= len(named) and rng.random() < 0.045:
                vaccines[rng.choice((RABIES, TRIPLE_FELINE))] = None
            if (index, member) == (3, 0):
                vaccines[RABIES] = previous_anniversary(today + timedelta(days=6))
            elif index == 4:
                vaccines[TRIPLE_FELINE] = None
            elif (index, member) == (5, 0):
                vaccines.update({RABIES: previous_anniversary(today - timedelta(days=9)), TRIPLE_FELINE: None})
            elif (index, member) == (5, 1) or index == 23:
                vaccines[RABIES] = previous_anniversary(today - timedelta(days=19))
            elif index == 22:
                vaccines[RABIES] = today - timedelta(days=38)

            cat = Cat(fixture_id("cat", f"{index}:{member}"), cat_name, litter, vaccines)
            owner.cats.append(cat)
            cat_created_at = utc(at(registered_on, 11))
            internal_on = max(birthday + timedelta(days=45), dose_base - timedelta(days=rng.randint(20, 120)))
            external_on = max(birthday + timedelta(days=60), dose_base - timedelta(days=rng.randint(7, 80)))
            updates = [cat_created_at, *(utc(at(day, 15)) for day in (*vaccines.values(), internal_on, external_on)
                                         if day is not None)]
            if index == 22:
                updates.append(utc(at(today - timedelta(days=33), 13)))
            updated_at = max(updates)
            rows.add("cats", id=cat.id, name=cat.name, birth_date=birthday if exact_birth else None,
                     birth_year=None if exact_birth else birthday.year, sex=sex, breed=breed.name, breed_option_id=breed.id,
                     coat=coat.name, coat_option_id=coat.id, color=color.name, color_option_id=color.id,
                     food_brand=brand.name, food_brand_id=brand.id, food_detail=variety.name, food_variety_id=variety.id,
                     litter_brand=litter_type.name if litter_type else "Usa las de CatWorld", litter_preference=litter,
                     litter_detail=litter_type.name if litter_type else None,
                     litter_detail_option_id=litter_type.id if litter_type else None,
                     personality=rng.choice(text.PERSONALITIES), care_instructions=rng.choice(text.CARE_NOTES),
                     last_internal_dewormer_name=internal.name, last_internal_dewormer_option_id=internal.id,
                     last_internal_deworming_date=internal_on,
                     last_external_dewormer_name=external.name, last_external_dewormer_option_id=external.id,
                     last_external_deworming_date=external_on,
                     last_triple_feline_date=vaccines[TRIPLE_FELINE], last_rabies_date=vaccines[RABIES], owner_id=owner.id,
                     vet_id=rng.choice(vet_ids) if rng.random() < 0.86 else None,
                     created_at=cat_created_at, updated_at=updated_at, created_by_id=ACTOR)
            if photo_index is not None:
                portrait, gallery = photos[photo_index]
                rows.add("cat_photos", cat_id=cat.id, content=portrait.variable, width=portrait.width,
                         height=portrait.height, byte_size=len(portrait.content), sha256=portrait.sha256)
                if cat_name in {"Chispa", "Yuyo", "Miga"}:
                    rows.add("cat_informational_photos", id=fixture_id("gallery", cat.id), cat_id=cat.id,
                             created_at=updated_at, content=gallery.variable)
    return owners


@dataclass(frozen=True)
class Visit:
    owner: Owner
    cats: tuple
    start: datetime
    end: datetime
    scenario: str = "ordinary"


@dataclass(frozen=True)
class Stay:
    index: int
    id: UUID
    visit: Visit
    booked_on: date
    cancelled_at: datetime | None
    agreed_amount: int | None


def schedule(today, owners, rng, future_rate):
    # start offset / hour, end offset / hour, and the business detail tied to this visit.
    nearby = (
        (-7, 14, -2, 11, "late-payment"),
        (-5, 11, 0, 16, "waived-litter"),
        (-2, 10, 2, 11, "departure-transfer"),
        (4, 11, 10, 17, "arrival-transfer"),
        (2, 15, 5, 10, "portrait-request"),
        (3, 15, 6, 12, "household-request"),
        (6, 11, 13, 16, "pending-price"),
        (-4, 16, 4, 10, "estimate"),
        (-2, 15, 3, 10, "ordinary"),
        (-1, 10, 1, 18, "extended"),
        (1, 15, 6, 16, "ordinary"),
        (4, 16, 8, 15, "discount"),
        (5, 14, 7, 10, "rounding"),
        (5, 16, 11, 15, "round-trip"),
        (5, 17, 7, 13, "ordinary"),
        (4, 15, 7, 12, "special-rate"),
        (6, 17, 12, 17, "ordinary"),
        (7, 15, 13, 16, "ordinary"),
        (0, 18, 4, 15, "ordinary"),
        (-2, 13, 1, 10, "ordinary"),
    )
    for owner, (start_day, hour, end_day, end_hour, scenario) in zip(owners, nearby):
        stay = Visit(owner, tuple(owner.cats), at(today + timedelta(days=start_day), hour),
                     at(today + timedelta(days=end_day), end_hour), scenario)
        yield stay
        if scenario == "extended":
            yield Visit(owner, stay.cats, stay.end, stay.end + timedelta(days=2), "extension")
    owner = owners[24]
    yield Visit(owner, tuple(owner.cats), at(today - timedelta(days=8), 11),
                at(today - timedelta(days=3), 15), "recent-balance")
    # Keep one cancelled duplicate and its replacement at the same scheduled interval.
    owner = owners[6]
    yield Visit(owner, tuple(owner.cats), at(today + timedelta(days=6), 11),
                at(today + timedelta(days=13), 16), "cancelled-duplicate")
    for owner, first, last, scenario in ((owners[25], -3, 3, "rate-tie"), (owners[26], -2, 6, "rate-change")):
        yield Visit(owner, tuple(owner.cats), at(future_rate + timedelta(days=first), 15),
                    at(future_rate + timedelta(days=last), 11), scenario)
    owner = owners[23]
    yield Visit(owner, tuple(owner.cats), at(today + timedelta(days=24), 15),
                at(today + timedelta(days=27), 10), "cancelled-trip")

    cutoff = today - timedelta(days=9)
    occupancy = Counter()
    for owner in owners:
        if owner.index in {20, 21}:  # Households with a new registration awaiting approval.
            continue
        only_once = owner.index >= len(text.HOUSEHOLDS) and rng.random() < 0.18
        repeat_gap = rng.choices((0.55, 0.9, 1.25, 1.8), (17, 44, 27, 12))[0]
        arrival = min(owner.registered_on + timedelta(days=rng.randint(9, 42)), cutoff - timedelta(days=2))
        while arrival < cutoff:
            # Summer and winter holidays skew the durations and frequency of visits.
            peak_travel = arrival.month in {1, 2, 7, 12}
            length = rng.choices((2, 3, 4, 5, 7, 9, 12, 16, 25, 34),
                                 (13, 16, 13, 11, 17, 11, 9, 5, 4, 1) if peak_travel else
                                 (16, 18, 15, 13, 13, 8, 7, 5, 4, 1))[0]
            departure = arrival + timedelta(days=length)
            if departure >= cutoff:
                break
            cats = tuple(owner.cats) if len(owner.cats) == 1 or rng.random() < 0.83 else (
                rng.choice(owner.cats),
            )
            scenario = "cancelled-history" if rng.random() < 0.018 else "history"
            if scenario != "cancelled-history":
                occupied_days = [arrival + timedelta(days=offset) for offset in range(length + 1)]
                if any(occupancy[day] + len(cats) > HISTORICAL_CAPACITY for day in occupied_days):
                    arrival += timedelta(days=rng.randint(2, 7))
                    continue
                for day in occupied_days:
                    occupancy[day] += len(cats)
                if rng.random() < 0.012:
                    scenario = "recorded-history"
            yield Visit(owner, cats, at(arrival, rng.randint(9, 17), rng.choice((0, 30))),
                        at(departure, rng.randint(10, 19), rng.choice((0, 30))), scenario)
            if only_once:
                break
            gap = round(rng.triangular(35, 510, 100 if peak_travel else 136) * repeat_gap)
            arrival = departure + timedelta(days=gap)

    for owner in rng.sample(owners[len(text.HOUSEHOLDS):], 30):
        first = today + timedelta(days=round(rng.triangular(12, 120, 27)))
        last = first + timedelta(days=rng.choices((2, 4, 5, 7, 9, 12, 16), (12, 14, 16, 18, 14, 9, 5))[0])
        yield Visit(owner, tuple(owner.cats), at(first, rng.randint(9, 17), rng.choice((0, 30))),
                    at(last, rng.randint(10, 19), rng.choice((0, 30))))



def nightly_category(cat_count, nights):
    if cat_count >= 3:
        return "THREE_PLUS_CATS"
    if cat_count == 2:
        return "TWO_CATS"
    if nights >= 30:
        return "ONE_CAT_30_PLUS"
    if nights >= 15:
        return "ONE_CAT_15_TO_29"
    if nights >= 7:
        return "ONE_CAT_7_TO_14"
    return "ONE_CAT"


def month_start(day, offset=0):
    year, month = divmod(day.year * 12 + day.month - 1 + offset, 12)
    return date(year, month + 1, 1)


def rate_periods(today):
    upcoming = month_start(today, 1)
    if (upcoming - today).days < 17:
        upcoming = month_start(today, 2)
    return (
        (date(1000, 1, 1), 3),
        (month_start(today, -60), 5), (month_start(today, -48), 9),
        (month_start(today, -36), 19), (month_start(today, -24), 43),
        (month_start(today, -12), 72), (month_start(today, -4), 88),
        (month_start(today), 100), (upcoming, 116), (month_start(upcoming, 3), 132),
    )


def add_reference_rates(rows, today, periods):
    # The first period already has its six categories after Flyway.
    for day, percentage in periods[1:]:
        registered = utc(at(min(today - timedelta(days=60), day - timedelta(days=75)), 12))
        for category, amount in NIGHTLY_RATES.items():
            rate = amount * percentage // 100
            rows.add("nightly_reference_rates", effective_from=day, category=category,
                     nightly_rate=rate, created_at=registered, updated_at=registered)
            rows.add("nightly_reference_rate_changes", id=fixture_id("nightly-rate", f"{day}:{category}"),
                     effective_from=day, category=category, new_nightly_rate=rate,
                     changed_by_id=ACTOR, changed_at=registered)


def add_sensitive_context(rows, stay, key):
    visit = stay.visit
    context = fixture_id("sensitive-context", key)
    rows.add("sensitive_stay_contexts", id=context, stay_id=stay.id, owner_id=visit.owner.id,
             owner_full_name=visit.owner.name, stay_start_at=visit.start, stay_end_at=visit.end,
             stay_cancelled_at=stay.cancelled_at)
    for cat in visit.cats:
        rows.add("sensitive_stay_context_cats", context_id=context, cat_id=cat.id, cat_name=cat.name)
    return context


def period_for_stay(periods, start, end):
    covered = []
    for (effective, percentage), (following, _) in zip(periods, (*periods[1:], (date.max, 0))):
        nights = (min(end, following) - max(start, effective)).days
        if nights > 0:
            covered.append((nights, effective, percentage))
    # For equal coverage, the fixture records the choice of the earlier period.
    return max(covered, key=lambda span: (span[0], -span[1].toordinal()))[1:]


def choose_note(visit, today, rng):
    if visit.scenario == "cancelled-duplicate":
        return "Reserva duplicada. Se mantiene la otra reserva de la familia."
    if visit.scenario.startswith("cancelled"):
        return rng.choice(text.CANCELLATION_NOTES)
    if visit.scenario == "pending-price":
        return "Recibimos la seña. Falta acordar el importe cuando la familia confirme si trae las piedritas."
    if visit.scenario == "departure-transfer":
        return "La familia trae las transportadoras. Coordinar el traslado de regreso con Joaquín."
    if visit.scenario == "arrival-transfer":
        return "Pasar a buscar a Yuyo y Menta. La familia retira a los dos al final de la estadía."
    if visit.scenario == "extended":
        return "La familia cambió la fecha de regreso. Bruma y Milo se quedan dos noches más."
    if visit.scenario == "extension":
        return "Dos noches extra por el cambio de vuelo. Retiran a los dos juntos."
    if visit.scenario == "waived-litter":
        return "Guardar la medicación de Chispa con su bolso para el retiro."
    if rng.random() < 0.63:
        return None
    if visit.end.date() < today:
        return rng.choice(text.HISTORY_NOTES)
    if visit.start.date() < today:
        return rng.choice(text.DEPARTURE_NOTES)
    return rng.choice(text.ARRIVAL_NOTES)


def add_stays(rows, today, rng, owners, periods):
    stays = []
    for index, visit in enumerate(schedule(today, owners, rng, periods[-2][0])):
        scenario = visit.scenario
        start, end = visit.start, visit.end
        start_day, end_day = start.date(), end.date()
        nights = (end_day - start_day).days
        booked_on = max(visit.owner.registered_on, min(start_day, today) - timedelta(days=rng.randint(8, 41)))
        cancelled_at = None
        if scenario == "extension":
            booked_on = today - timedelta(days=1)
        if scenario.startswith("cancelled"):
            cancelled_at = at(min(start_day - timedelta(days=2), today - timedelta(days=1)), 11)
            booked_on = min(booked_on, cancelled_at.date() - timedelta(days=2))
        booked_at = utc(at(booked_on, 14))
        recorded = scenario == "recorded-history"
        arrival = start + timedelta(minutes=10) if recorded else None
        departure = end - timedelta(minutes=15) if recorded else None
        changed_at = utc(departure + timedelta(minutes=5) if recorded else cancelled_at) if (
            recorded or cancelled_at
        ) else booked_at

        cat_count = len(visit.cats)
        effective, percentage = period_for_stay(periods, start_day, end_day)
        special_rate = scenario == "special-rate"
        night_rate = 28_000 if special_rate else NIGHTLY_RATES[nightly_category(cat_count, nights)] * percentage // 100
        arrival_transfer = scenario in {"arrival-transfer", "round-trip"} or (
            scenario == "history" and rng.random() < 0.13
        )
        departure_transfer = scenario in {"departure-transfer", "round-trip"} or (
            scenario == "history" and rng.random() < 0.11
        )
        transfer_waived = scenario == "round-trip"
        transfer_rate = TRANSFER_RATE * percentage // 100 if arrival_transfer or departure_transfer else None
        transfer_amount = 0 if transfer_waived else (transfer_rate or 0) * (arrival_transfer + departure_transfer)

        pending = scenario in {"pending-price", "cancelled-duplicate"}
        quoted = not pending and (today - booked_on).days <= 150 and scenario != "cancelled-history"
        legacy_litter = not pending and not quoted
        choices = tuple("HALF" if legacy_litter and cat.litter == "SHARED" else "OWN" for cat in visit.cats)
        half_kilos = choices.count("HALF")
        litter_rate = LITTER_RATE * percentage // 100
        litter_mode = "OMITTED"
        litter_kg = None
        litter_amount = nights * half_kilos * litter_rate // 2
        if quoted:
            if scenario in {"waived-litter", "departure-transfer"}:
                litter_mode = "WAIVED"
            elif scenario == "estimate" or (scenario in {"history", "ordinary"} and rng.random() < 0.19):
                litter_mode = "ESTIMATE_ACCEPTED"
                litter_kg = Decimal(nights * cat_count) / 2
                litter_amount = int(litter_kg * litter_rate + Decimal("0.5"))
            elif scenario in {"arrival-transfer", "discount", "rounding"}:
                litter_mode = "AMOUNT"
                litter_amount = {"arrival-transfer": 5_000, "discount": 8_000, "rounding": 3_000}[scenario]
        accommodation = night_rate * nights
        subtotal = accommodation + transfer_amount + litter_amount
        adjustment = 0
        reason_code = None
        reason = None
        if scenario == "discount":
            adjustment = -7_000
            reason_code = "DISCOUNT"
            reason = "Descuento acordado por las estadías anteriores de la familia."
        elif scenario == "rounding" or scenario == "late-payment":
            adjustment = (5_000 - subtotal % 5_000) % 5_000
            reason_code = "ROUNDING" if adjustment else None
        agreed_amount = None if pending else subtotal + adjustment

        stay = Stay(index, fixture_id("stay", index), visit, booked_on, cancelled_at, agreed_amount)
        stays.append(stay)
        rows.add("stays", id=stay.id, start_at=start, end_at=end, cancelled_at=cancelled_at,
                 notes=choose_note(visit, today, rng), owner_id=visit.owner.id, created_at=booked_at,
                 updated_at=changed_at, created_by_id=ACTOR, retained_nightly_rate=None if pending else night_rate,
                 arrival_transfer_required=arrival_transfer, departure_transfer_required=departure_transfer,
                 retained_transfer_rate=transfer_rate, transfer_waived=transfer_waived,
                 retained_litter_rate_per_kg=litter_rate if half_kilos else None,
                 price_pending=pending, agreed_amount=agreed_amount, quote_price_captured=quoted,
                 movement_status="CHECKED_OUT" if recorded else "RESERVED", movement_revision=2 if recorded else 0)

        for cat, litter in zip(visit.cats, choices):
            rows.add("stay_cat", stay_id=stay.id, cat_id=cat.id, litter_choice=litter)
        if recorded:
            for movement_type, occurrence in (("ARRIVAL", arrival), ("DEPARTURE", departure)):
                rows.add("stay_actual_movements", stay_id=stay.id, movement_type=movement_type,
                         occurred_at_utc=utc(occurrence), registered_at_utc=utc(occurrence + timedelta(minutes=5)),
                         recorded_by_id=ACTOR, recorded_by="demo", version=0)
        if pending:
            continue

        context = add_sensitive_context(rows, stay, f"pricing:{index}") if adjustment else None
        stored_choices = ",".join(f"{cat.id}={choice}" for cat, choice in zip(visit.cats, choices)) if legacy_litter else None
        rows.add("stay_pricing_decisions", id=fixture_id("pricing", index), stay_id=stay.id,
                 retained_nightly_rate=night_rate, new_number_of_nights=nights, new_agreed_amount=agreed_amount,
                 decided_by_id=ACTOR, decided_at=booked_at, reason=reason or reason_code,
                 arrival_transfer_required=arrival_transfer, departure_transfer_required=departure_transfer,
                 retained_transfer_rate=transfer_rate, transfer_waived=transfer_waived,
                 litter_rate_per_kg=litter_rate if half_kilos else None,
                 litter_daily_half_kilos=half_kilos, litter_choices=stored_choices, sensitive_context_id=context,
                 quoted_start_at=start if quoted else None, quoted_end_at=end if quoted else None,
                 quoted_nights=nights if quoted else None,
                 quoted_rate_effective_from=effective if quoted and not special_rate else None,
                 quoted_nightly_amount=night_rate if quoted else None,
                 quoted_special_nightly=special_rate if quoted else None,
                 quoted_accommodation_amount=accommodation if quoted else None,
                 quoted_arrival_transfer=arrival_transfer if quoted else None,
                 quoted_departure_transfer=departure_transfer if quoted else None,
                 quoted_transfer_waived=transfer_waived if quoted else None,
                 quoted_transfer_rate=transfer_rate if quoted else None,
                 quoted_transfer_amount=transfer_amount if quoted else None,
                 quoted_litter_mode=litter_mode if quoted else None,
                 quoted_litter_amount=litter_amount if quoted else None, quoted_litter_kg=litter_kg,
                 quoted_litter_rate=litter_rate if litter_kg is not None else None,
                 quoted_subtotal=subtotal if quoted else None,
                 quoted_adjustment_amount=adjustment if quoted else None,
                 quoted_adjustment_reason=reason if quoted else None,
                 quoted_adjustment_reason_code=reason_code if quoted else None)
    return stays


def add_payments(rows, today, rng, stays):
    def payment(stay, key, amount, paid_at, note, *, annulled_at=None, reason=None):
        payment_id = fixture_id("payment", f"{stay.index}:{key}")
        recorded_at = utc(paid_at)
        updated_at = utc(annulled_at) if annulled_at else recorded_at
        rows.add("stay_payments", id=payment_id, stay_id=stay.id, amount=amount, payment_date=paid_at.date(),
                 note=note, annulled=annulled_at is not None, registered_by_id=ACTOR,
                 created_at=recorded_at, updated_at=updated_at)
        if annulled_at is not None:
            context = add_sensitive_context(rows, stay, f"annulled:{payment_id}")
            rows.add("stay_payment_annulments", id=fixture_id("annulment", payment_id),
                     stay_id=stay.id, payment_id=payment_id, annulled_by_id=ACTOR, annulled_at=updated_at,
                     reason=reason, sensitive_context_id=context, amount=amount, payment_date=paid_at.date(),
                     payment_note=note, registered_by_id=ACTOR, registered_at=recorded_at)

    for stay in stays:
        visit = stay.visit
        scenario = visit.scenario
        booked = at(stay.booked_on, 16)
        deposit_time = min(booked + timedelta(days=rng.randint(0, 3)), at(today - timedelta(days=1), 16))
        agreed = stay.agreed_amount
        deposit = agreed // 3 if agreed else 0
        if stay.cancelled_at is not None:
            if scenario == "cancelled-trip":
                payment(stay, "deposit", deposit, min(deposit_time, stay.cancelled_at - timedelta(days=1)),
                        "Seña por transferencia.", annulled_at=stay.cancelled_at + timedelta(minutes=15),
                        reason="La familia canceló y se le reintegró la seña.")
            continue
        if scenario == "pending-price":
            payment(stay, "deposit", 40_000, deposit_time, "Seña por transferencia. Falta confirmar el precio.")
            continue
        departed = visit.end.date() < today
        if scenario in {"late-payment", "recent-balance"} or rng.random() < (0.32 if departed else 0.67):
            payment(stay, "deposit", deposit, deposit_time, "Seña por transferencia.")
            if scenario == "late-payment":
                payment(stay, "duplicate", deposit, deposit_time + timedelta(minutes=7), "Seña por transferencia.",
                        annulled_at=deposit_time + timedelta(hours=1),
                        reason="Se registró dos veces la misma transferencia.")
        else:
            deposit = 0
        if departed and scenario != "recent-balance":
            if scenario == "late-payment":
                paid_at = at(visit.end.date() + timedelta(days=1), 10)
                note = "La familia transfirió el saldo al día siguiente del retiro."
            else:
                paid_at = visit.end
                note = "Saldo al retirar." if deposit else "Pago al retirar."
            payment(stay, "balance", agreed - deposit, paid_at, note)



def registration_profile(name, sex, photo_index, submitted, options, brand, variety, exact_birth):
    color, coat = PHOTO_LOOKS[photo_index]
    birthday = submitted - timedelta(days=530 if exact_birth else 980)
    entries = {"breed": options["breed"]["Común"], "foodBrand": brand, "foodDetail": variety}
    proposed = {
        "name": name, "sex": sex, "personality": "Al principio se queda en la cucha. Sale solo a explorar.",
        "coat": "Largo" if coat == "Pelo largo" else "Corto", "color": color,
        "careInstructions": "Come su ración a la mañana. Dejar la mantita del bolso cerca de la cama.",
        RABIES: (submitted - timedelta(days=11)).isoformat(),
        TRIPLE_FELINE: (submitted - timedelta(days=18)).isoformat(),
    }
    if exact_birth:
        proposed["birthDate"] = birthday.isoformat()
        entries["lastInternalDewormerName"] = options["lastInternalDewormerName"][text.DEWORMERS[2]]
        entries["lastExternalDewormerName"] = options["lastExternalDewormerName"][text.FLEA_TREATMENTS[3]]
        proposed["lastInternalDewormingDate"] = (submitted - timedelta(days=10)).isoformat()
        proposed["lastExternalDewormingDate"] = (submitted - timedelta(days=11)).isoformat()
    else:
        proposed["birthYear"] = str(birthday.year)
    proposed.update((key, entry.name) for key, entry in entries.items())
    selected = {key: str(entry.id) for key, entry in entries.items()}
    selected["foodDetailBrand"] = selected["foodBrand"]
    return proposed, selected



def render_vaccine_evidence(documents):
    helper = Path(__file__).resolve().with_name("render-vaccine-evidence.ps1")
    result = subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-File", str(helper)],
        input=json.dumps(documents, ensure_ascii=True).encode("ascii"),
        capture_output=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    if result.returncode:
        raise SeedError(f"Rendering the demo vaccine evidence failed: {result.stderr.decode(errors='replace').strip()}")
    images = result.stdout.splitlines()
    if len(images) != len(documents):
        raise SeedError("The demo vaccine renderer did not produce one image per evidence page.")
    return [base64.b64decode(image, validate=True) for image in images]


def vaccine_document(cat_name, proposed, page, reference):
    title, caption, vaccine = EVIDENCE_PAGES[page]
    doses = (vaccine,) if vaccine else proposed
    return {
        "kind": page, "title": title, "caption": caption, "catName": cat_name, "reference": reference,
        "doses": [{"label": VACCINE_LABELS[key], "date": proposed[key].strftime("%d/%m/%Y"),
                   "lot": f"{'R' if key == RABIES else 'T'}-{reference}"} for key in doses],
    }


def add_intakes(rows, today, owners, options, brands, varieties, photos):
    evidence = []

    def invitation(owner, submitted, requested, originals, *, new_cat=False, closed_at=None):
        invitation_id = fixture_id("intake-invitation", owner.id)
        # These submissions are already in the team's inbox. No usable link is generated.
        original_scope = {str(cat): originals.get(cat, {}) if closed_at is None else {} for cat in requested}
        rows.add("cat_intake_invitations", id=invitation_id, owner_id=owner.id,
                 token_hash=hashlib.sha256(invitation_id.bytes).hexdigest(),
                 allow_new_cats=new_cat, scope_snapshot=json_text(original_scope),
                 requested_fields_snapshot=json_text({str(cat): fields for cat, fields in requested.items()}),
                 expires_at=utc(at(submitted + timedelta(days=5), 10)),
                 revoked_at=utc(at(today - timedelta(days=1), 20)) if closed_at is None else None,
                 submitted_at=closed_at, explicit_requests=True)
        return invitation_id

    def review(invite, name, submitted, *, cat=None, original=None, proposed=None, selected=None,
               portrait=None, doses=None, pages=(), approved_at=None, dismissed_at=None):
        review_id = fixture_id("intake-review", f"{invite}:{name}")
        rows.add("cat_intake_reviews", id=review_id, invitation_id=invite, cat_id=cat.id if cat else None,
                 draft_id=None if cat else fixture_id("intake-draft", review_id), cat_name=name, revision=1,
                 original_fields=json_text(original or {}), proposed_fields=json_text(proposed or {}),
                 proposed_option_ids=json_text(selected) if selected else None,
                 proposed_food_detail_brand=proposed.get("foodBrand") if proposed else None,
                 submitted_at=utc(at(submitted, 12)), approved_at=approved_at, dismissed_at=dismissed_at)
        if portrait is not None:
            rows.add("cat_intake_photos", id=fixture_id("intake-portrait", review_id), review_id=review_id,
                     content=portrait.variable, portrait_width=portrait.width, portrait_height=portrait.height,
                     portrait_sha256=portrait.sha256, frame_x=50, frame_y=50, frame_zoom=100)
        for page in pages:
            reference = f"DEMO-{review_id.hex[:5].upper()}"
            document = vaccine_document(name, doses, page, reference)
            evidence.append((fixture_id("intake-evidence", f"{review_id}:{page}"), review_id, None, document))

    submitted = today - timedelta(days=1)
    owner = owners[4]
    cat = owner.cats[0]
    invite = invitation(owner, submitted, {cat.id: ["profilePhoto", TRIPLE_FELINE, "vaccineEvidence"]}, {})
    review(invite, cat.name, submitted, cat=cat, portrait=photos[2][0])

    submitted = today - timedelta(days=2)
    owner = owners[5]
    tilo, miga = owner.cats
    originals = {cat.id: {RABIES: cat.vaccines[RABIES].isoformat()} for cat in owner.cats}
    requested = {
        tilo.id: [TRIPLE_FELINE, RABIES, "vaccineEvidence"],
        miga.id: [RABIES, "vaccineEvidence"],
    }
    invite = invitation(owner, submitted, requested, originals)
    for cat, field, pages in ((tilo, TRIPLE_FELINE, ("cover", "triple")), (miga, RABIES, ("register",))):
        dose = submitted - timedelta(days=3)
        review(invite, cat.name, submitted, cat=cat, original=originals[cat.id],
               proposed={field: dose.isoformat()}, doses={field: dose}, pages=pages)

    for index, name, sex, photo_index, exact_birth in (
        (20, "Miel", "FEMALE", 5, True), (21, "Coco", "MALE", 6, False),
    ):
        owner = owners[index]
        submitted = today - timedelta(days=index - 18)
        invite = invitation(owner, submitted, {}, {}, new_cat=True)
        brand = brands[index % len(brands)]
        proposed, selected = registration_profile(name, sex, photo_index, submitted, options, brand,
                                                  varieties[brand.id][2], exact_birth)
        doses = {field: date.fromisoformat(proposed[field]) for field in (RABIES, TRIPLE_FELINE)}
        review(invite, name, submitted, proposed=proposed, selected=selected, portrait=photos[photo_index][0],
               doses=doses, pages=("register", "lots") if exact_birth else ("register",))

    for index, approved in ((22, True), (23, False)):
        owner = owners[index]
        cat = owner.cats[0]
        submitted = today - timedelta(days=34 if approved else 25)
        decided_at = utc(at(submitted + timedelta(days=1), 13))
        invite = invitation(owner, submitted, {cat.id: [RABIES, "vaccineEvidence"]}, {}, closed_at=decided_at)
        review(invite, cat.name, submitted, cat=cat, approved_at=decided_at if approved else None,
               dismissed_at=None if approved else decided_at)
        if approved:
            document = vaccine_document(cat.name, {RABIES: cat.vaccines[RABIES]}, "register", "DEMO-CIRUELA")
            evidence.append((fixture_id("intake-evidence", cat.id), None, cat.id, document))

    images = render_vaccine_evidence([document for _, _, _, document in evidence])
    for (photo_id, review_id, cat_id, _), content in zip(evidence, images, strict=True):
        if cat_id is not None:
            rows.add("cat_informational_photos", id=photo_id, cat_id=cat_id,
                     created_at=utc(at(today - timedelta(days=33), 13)), content=content)
        else:
            rows.add("cat_intake_photos", id=photo_id, review_id=review_id, content=content,
                     portrait_width=None, portrait_height=None, portrait_sha256=None, frame_x=None, frame_y=None,
                     frame_zoom=None)


def add_operations_tasks(rows, today, owners, stays):
    yesterday = today - timedelta(days=1)
    created = utc(at(yesterday, 15))
    planned = {stay.visit.scenario: stay for stay in stays}
    manuel = owners[1]
    examples = (
        ("Etiquetar las transportadoras de Selva y Copito para el traslado de vuelta.",
         today + timedelta(days=1), planned["departure-transfer"].id, None, None),
        ("Confirmar con Manuel que retira a las 16.", today, None, manuel.id, None),
        ("Preparar la medicación de Chispa para el retiro.", today, None, None, manuel.cats[0].id),
        ("Pedirle a Raúl la antirrábica actualizada de Yuyo antes del ingreso.",
         today + timedelta(days=2), planned["arrival-transfer"].id, None, None),
        ("Reponer mantas limpias en el mueble del pasillo.", yesterday, None, None, None),
        ("Contar las palitas y separar las que se rompieron.", None, None, None, None),
        ("Dejar lista la bolsa de alimento para el retiro de Caléndula.",
         today - timedelta(days=2), planned["late-payment"].id, None, None),
    )
    for index, (description, due, stay_id, linked_owner_id, linked_cat_id) in enumerate(examples):
        rows.add("operations_tasks", id=fixture_id("operations-task", index), description=description,
                 due_date=due, stay_id=stay_id, owner_id=linked_owner_id, cat_id=linked_cat_id,
                 created_by_id=ACTOR, created_by_username="demo",
                 created_at=utc(at(today - timedelta(days=3), 15)) if index == 6 else created)
    transitions = ((6, 1, True, today - timedelta(days=2), 10),
                   (4, 1, True, yesterday, 17), (4, 2, False, yesterday, 18))
    for index, revision, resolved, day, hour in transitions:
        rows.add("operations_task_transitions", id=fixture_id("operations-task-transition", f"{index}:{revision}"),
                 task_id=fixture_id("operations-task", index), revision=revision, resolved=resolved, actor_id=ACTOR,
                 actor_username="demo", occurred_at=utc(at(day, hour)))


def count_rows(table, condition=None):
    where = f" WHERE {condition}" if condition else ""
    return f"(SELECT COUNT(*) FROM {table}{where})"


SEED_STATUS = (
    (count_rows("owners"), OWNER_COUNT),
    (f"{count_rows('cats')} > 500", 1),
    (count_rows("vets"), len(text.VET_NAMES)),
    (f"{count_rows('stays', 'cancelled_at IS NULL')} > 1000", 1),
    (f"{count_rows('stays', 'cancelled_at IS NOT NULL')} > 0", 1),
    (f"{count_rows('stay_payments')} > 1000", 1),
    ("""EXISTS (SELECT 1 FROM stays a JOIN stay_cat ca ON ca.stay_id = a.id
                 JOIN stay_cat cb ON cb.cat_id = ca.cat_id JOIN stays b ON b.id = cb.stay_id
                 WHERE a.cancelled_at IS NULL AND b.cancelled_at IS NULL AND a.end_at = b.start_at)""", 1),
    (count_rows("stay_payment_annulments"), 2),
    (count_rows("nightly_reference_rates"), 60),
    (count_rows("nightly_reference_rate_changes"), 54),
    (f"{count_rows('stay_pricing_decisions', 'quoted_start_at IS NOT NULL')} > 20", 1),
    (f"{count_rows('stays s JOIN stay_payments p ON p.stay_id = s.id', 'p.payment_date > DATE(s.end_at)')} > 0", 1),
    (count_rows("stays s JOIN stay_payments p ON p.stay_id = s.id",
                "s.price_pending AND s.cancelled_at IS NULL AND NOT p.annulled"), 1),
    (count_rows("cat_intake_invitations", "explicit_requests"), 6),
    (count_rows("cat_intake_reviews", "approved_at IS NULL AND dismissed_at IS NULL"), 5),
    (count_rows("cat_intake_reviews", "approved_at IS NOT NULL OR dismissed_at IS NOT NULL"), 2),
    (count_rows("cat_profile_options", "category = 'breed' AND active"), 40),
    (count_rows("food_brands", "active"), 20),
    (count_rows("food_varieties", "active"), 100),
    (count_rows("cat_profile_options", "category = 'litterDetail' AND active"), 18),
    (count_rows("cat_profile_options", "category = 'lastInternalDewormerName' AND active"), 12),
    (count_rows("cat_profile_options", "category = 'lastExternalDewormerName' AND active"), 12),
    (count_rows("cat_photos"), 5),
    (count_rows("cat_informational_photos"), 4),
    (count_rows("cat_intake_photos"), 9),
    (count_rows("operations_tasks"), 7),
    (count_rows("operations_task_transitions"), 3),
)

SEED_STATUS_QUERY = "SELECT\n    " + ",\n    ".join(expression for expression, _ in SEED_STATUS) + ";"
SEED_STATUS_COUNTS = tuple(count for _, count in SEED_STATUS)


def generate(today):
    rng = random.Random(44_709)
    rows = FixtureRows()
    photos = load_photos()
    options, brands, varieties = catalog(rows)
    periods = rate_periods(today)
    add_reference_rates(rows, today, periods)
    owners = add_households(rows, today, rng, options, brands, varieties, photos)
    stays = add_stays(rows, today, rng, owners, periods)
    add_payments(rows, today, rng, stays)
    add_intakes(rows, today, owners, options, brands, varieties, photos)
    add_operations_tasks(rows, today, owners, stays)
    return rows, photos



def write_fixture(output, today, rows, photos):
    output.write(f"-- CatWorld demo dataset for {today} (America/Argentina/Buenos_Aires).\n")
    output.write("""SET NAMES utf8mb4;
SET SESSION sql_mode = CONCAT_WS(',', NULLIF(@@SESSION.sql_mode, ''), 'NO_BACKSLASH_ESCAPES');
START TRANSACTION;
SET @demo_actor = (SELECT id FROM user_accounts WHERE username = 'demo' AND enabled AND role = 'ADMIN');
CREATE TEMPORARY TABLE require_fresh_demo_schema (
    seedable BOOLEAN NOT NULL,
    CONSTRAINT fresh_demo_schema CHECK (seedable = TRUE)
);
INSERT INTO require_fresh_demo_schema (seedable)
SELECT COALESCE(DATABASE() = 'catworld_demo', FALSE)
    AND @demo_actor IS NOT NULL
    AND EXISTS (SELECT 1 FROM demo_activity WHERE id = 1)
    AND NOT EXISTS (SELECT 1 FROM owners)
    AND NOT EXISTS (SELECT 1 FROM cats)
    AND NOT EXISTS (SELECT 1 FROM vets)
    AND NOT EXISTS (SELECT 1 FROM stays)
    AND NOT EXISTS (SELECT 1 FROM food_brands)
    AND (SELECT COUNT(*) FROM cat_profile_options) = 3;
DROP TEMPORARY TABLE require_fresh_demo_schema;
""")
    for pair in photos:
        for photo in pair:
            output.write(f"SET {sql_value(photo.variable)} = {sql_value(photo.content)};\n")
    initial_rate_at = sql_value(utc(at(today - timedelta(days=HISTORY_DAYS + 10), 12)))
    for category, amount in NIGHTLY_RATES.items():
        output.write(f"UPDATE nightly_reference_rates SET nightly_rate = {amount * 3 // 100}, "
                     f"created_at = {initial_rate_at}, updated_at = {initial_rate_at} "
                     f"WHERE effective_from = '1000-01-01' AND category = {sql_value(category)};\n")
    output.write(f"UPDATE transfer_rates SET transfer_rate = {TRANSFER_RATE} WHERE id = 1;\n")
    output.write(f"UPDATE litter_rates SET litter_rate_per_kg = {LITTER_RATE} WHERE id = 1;\n")
    rows.write(output)
    output.write("COMMIT;\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", required=True, type=date.fromisoformat, help="Business date (YYYY-MM-DD)")
    parser.add_argument("--output", type=Path, help="Write UTF-8 SQL to this file (default: stdout)")
    args = parser.parse_args()
    try:
        rows, photos = generate(args.date)
        if args.output is None:
            sys.stdout.reconfigure(encoding="utf-8")
            write_fixture(sys.stdout, args.date, rows, photos)
        else:
            with args.output.open("w", encoding="utf-8", newline="\n") as output:
                write_fixture(output, args.date, rows, photos)
    except (OSError, SeedError, ValueError, OverflowError) as error:
        print(f"Demo seed failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
