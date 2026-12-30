# ================================================================
# JTK Data Processing
# Description: Processing scripts for JTK application data.
# Author: Jerry
# License: MIT
# ================================================================

import argparse
import csv
import json
import os
import pathlib
import re
from collections import Counter
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from itertools import product

from dotenv import dotenv_values
from pypdf import PdfReader

MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec"
AMOUNT = r"(?:-\s*)?[\d,]+\.\d{2}"
PERIOD_RE = re.compile(r"From (\w+ \d{1,2}, \d{4}) to (\w+ \d{1,2}, \d{4})")
OPENING_RE = re.compile(rf"Opening Balance\s+(\$?{AMOUNT})")
DATE_RE = re.compile(rf"^(\d{{1,2}}) ({MONTHS})\s+(.*)$")
TWO_RE = re.compile(rf"^(.*?)\s*({AMOUNT})\s+({AMOUNT})$")
ONE_RE = re.compile(rf"^(.*?\S)\s+({AMOUNT})$")
PAGE_NOISE_RE = re.compile(
    r"^(\d+ of \d+|Please check this Account Statement|Details of your account activity)")
ETRANSFER_HEADER_RE = re.compile(
    r"^e[\s-]?transfer\s+(?:sent|received)(?:\s+.*)?$", re.I
)
MC_PERIOD_RE = re.compile(
    rf"STATEMENT FROM ({MONTHS.upper()}) \d{{1,2}}(?:, \d{{4}})? "
    rf"TO ({MONTHS.upper()}) \d{{1,2}}, (\d{{4}})"
)
MC_PREV_RE = re.compile(r"PREVIOUS ACCOUNT BALANCE\s+(-?\$?[\d,]+\.\d{2})", re.I)
MC_HEADER_RE = re.compile(r"^(TRANSACTION POSTING ACTIVITY|DATE ACTIVITY DESCRIPTION)")
MC_TXN_RE = re.compile(
    rf"^({MONTHS.upper()}) (\d{{1,2}}) ({MONTHS.upper()}) (\d{{1,2}}) (.*)$"
)
MC_AMOUNT_RE = re.compile(r"^-?\$[\d,]+\.\d{2}$")
MC_REF_RE = re.compile(r"^\d{15,}$")
MC_NOISE_RE = re.compile(
    r"^(\d+ OF \d+$|STATEMENT FROM|RBC.{0,3} .*Mastercard|"
    r"\d{4} \d{2}\*\* |.* - (PRIMARY|AUTHORIZED))"
)

OUTPUT_PATH = pathlib.Path(__file__).parent / "output" / "transactions"
OUTPUT_PATH.mkdir(parents=True, exist_ok=True)


def load_account_config():
    """Load statement folder names and their account types."""

    env_path = pathlib.Path(__file__).parent.parent / "env" / ".env"
    values = dotenv_values(env_path, encoding="utf-8-sig")
    keys = (
        "STATEMENT_SAVINGS_ACCOUNTS",
        "STATEMENT_CHEQUING_ACCOUNT",
        "STATEMENT_CREDIT_CARD_ACCOUNT",
    )

    # Process environment values take precedence over the local .env file.
    settings = {key: os.environ.get(key, values.get(key)) for key in keys}
    if any(not settings[key] for key in keys):
        raise ValueError(f"Set {', '.join(keys)} in {env_path} or the environment")

    try:
        savings = json.loads(settings["STATEMENT_SAVINGS_ACCOUNTS"])
    except json.JSONDecodeError as error:
        raise ValueError(
            "STATEMENT_SAVINGS_ACCOUNTS must be a JSON array of folder names"
        ) from error

    if not isinstance(savings, list) or not savings:
        raise ValueError("STATEMENT_SAVINGS_ACCOUNTS must be a non-empty JSON array")

    chequing = settings["STATEMENT_CHEQUING_ACCOUNT"]
    credit_card = settings["STATEMENT_CREDIT_CARD_ACCOUNT"]
    folders = [*savings, chequing, credit_card]

    invalid_folders = [
        folder
        for folder in folders
        if (
                not isinstance(folder, str)
                or not folder.strip()
                or folder != folder.strip()
                or folder.endswith(".")
                or any(char in folder for char in '\\/:*?"<>|')
        )
    ]

    if invalid_folders:
        raise ValueError("Statement accounts must be non-empty folder names")

    if len({folder.casefold() for folder in folders}) != len(folders):
        raise ValueError("Statement account folder names must be distinct")

    if any(folder.casefold() == "credit card" for folder in [*savings, chequing]):
        raise ValueError("'Credit Card' is reserved for the credit card ledger account")

    return {
        **{folder: "Savings" for folder in savings},
        chequing: "Chequing",
        credit_card: "Credit Card",
    }


#
#
def load_transaction_overrides():
    """Load explicit classifications for exact source transaction identities."""

    overrides_path = pathlib.Path(__file__).parent / "transfer_overrides.json"
    if not overrides_path.exists():
        return {}

    with open(overrides_path, encoding="utf-8-sig") as file:
        entries = json.load(file)

    fields = {"date", "account", "description", "amount", "direction", "type"}
    if not isinstance(entries, list):
        raise ValueError(f"{overrides_path} must contain a JSON array")

    overrides = {}
    for entry in entries:
        if (
                not isinstance(entry, dict)
                or set(entry) != fields
                or not all(isinstance(entry[key], str) and entry[key] for key in fields)
                or entry["direction"] not in ("withdrawal", "deposit")
                or entry["type"] not in ("INCOME", "EXPENSE", "TRANSFER", "REVIEW")
        ):
            raise ValueError("Invalid transaction override entry")
        if (
                (entry["type"] == "INCOME" and entry["direction"] != "deposit")
                or (entry["type"] == "EXPENSE" and entry["direction"] != "withdrawal")
        ):
            raise ValueError("Income overrides require deposits and expense overrides require withdrawals")
        try:
            transaction_date = date.fromisoformat(entry["date"])
            amount = Decimal(entry["amount"])
        except (ValueError, InvalidOperation) as error:
            raise ValueError("Invalid date or amount in transaction override") from error
        if not amount.is_finite() or amount <= 0:
            raise ValueError("Invalid amount in transaction override")
        identity = (
            transaction_date,
            entry["account"],
            entry["description"],
            amount,
            entry["direction"],
        )
        if identity in overrides:
            raise ValueError("Duplicate transaction override entry")
        overrides[identity] = entry["type"]

    return overrides


def money(s):
    """Convert a string like '$1,234.56' to a float."""

    return float("".join(s.split()).replace("$", "").replace(",", ""))


def read_text(path):
    """Extract text from a PDF file."""

    reader = PdfReader(path)
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def resolve_group(group, balance, new_balance):
    """Pick deposit/withdrawal for same-day rows so they add up to the balance change."""

    # Amounts have no direction in the statement; infer signs from the balance change.
    target = round(new_balance - balance, 2)
    for signs in product((1, -1), repeat=len(group)):
        if round(sum(s * r["amount"] for s, r in zip(signs, group)), 2) == target:
            break
    else:
        signs = [1 if target >= 0 else -1] * len(group)

    running = balance
    for s, r in zip(signs, group):
        amount = r.pop("amount")
        running = round(running + s * amount, 2)
        r["withdrawal"] = amount if s < 0 else None
        r["deposit"] = amount if s > 0 else None
        r["balance"] = running


def parse_activity(text):
    """Return the 'Details of your account activity' rows as a list of dicts."""

    period = PERIOD_RE.search(text)
    if not period:
        return None

    start = datetime.strptime(period.group(1), "%B %d, %Y")
    end = datetime.strptime(period.group(2), "%B %d, %Y")

    rows = []
    group = []
    balance = None
    date = None
    in_table = False
    noise = False
    pending_description = None

    # Ignore page headers and footers until the next dated transaction.
    for line in text.splitlines():
        line = line.strip()
        if PAGE_NOISE_RE.match(line):
            noise = True
            continue
        if line.startswith("Opening Balance"):
            balance = money(OPENING_RE.match(line).group(1))
            in_table = True
            continue
        if line.startswith("Closing Balance"):
            if pending_description:
                raise ValueError("Incomplete e-transfer transaction before closing balance")
            in_table = False
            continue
        if not in_table:
            continue

        m = DATE_RE.match(line)
        if m:
            if pending_description:
                raise ValueError("Incomplete e-transfer transaction before next dated row")
            day, mon, line = int(m.group(1)), m.group(2), m.group(3)
            month = datetime.strptime(mon, "%b").month
            date = datetime(start.year if month >= start.month else end.year, month, day).date()

        if m:
            noise = False

        two = TWO_RE.match(line)
        one = ONE_RE.match(line)
        if two or one:
            noise = False
            t = two or one
            description = t.group(1).strip()
            if pending_description:
                description = f"{pending_description} {description}".strip()
                pending_description = None
            row = {
                "date": date,
                "description": description,
                "amount": money(t.group(2)),
            }
            rows.append(row)
            group.append(row)
            if two:
                new_balance = money(two.group(3))
                resolve_group(group, balance, new_balance)
                balance = new_balance
                group = []

        elif line and not noise and ETRANSFER_HEADER_RE.fullmatch(line):
            if pending_description:
                raise ValueError("Incomplete e-transfer transaction before another e-transfer")
            pending_description = line

        elif pending_description and line and not noise:
            pending_description += " " + line

        elif rows and line and not noise:
            rows[-1]["description"] += " " + line

    if pending_description:
        raise ValueError("Incomplete e-transfer transaction at end of statement")

    return rows


def parse_credit_card(text):
    """Return credit card statement rows as a list of dicts (None if not a card statement)."""

    period = MC_PERIOD_RE.search(text)
    if not period:
        return None

    end_year = int(period.group(3))
    end_month = datetime.strptime(period.group(2), "%b").month
    prev = MC_PREV_RE.search(text)
    balance = money(prev.group(1)) if prev else 0.0

    rows = []
    in_table = False
    for line in text.splitlines():
        line = line.strip()
        if MC_HEADER_RE.match(line):
            in_table = True
            continue

        if line.startswith(("TOTAL ACCOUNT BALANCE", "CREDIT BALANCE")):
            in_table = False
            continue

        if not in_table or not line or MC_NOISE_RE.match(line):
            continue

        m = MC_TXN_RE.match(line)
        if m:
            month = datetime.strptime(m.group(1), "%b").month
            year = end_year - 1 if month > end_month else end_year
            date = datetime(year, month, int(m.group(2))).date()
            rows.append({
                "date": date,
                "description": m.group(5).strip(),
                "withdrawal": None,
                "deposit": None,
                "balance": None,
            })

        elif rows and MC_REF_RE.fullmatch(line):
            if "reference" in rows[-1]:
                raise ValueError("Multiple reference numbers for one credit card transaction")
            rows[-1]["reference"] = line

        elif MC_AMOUNT_RE.match(line) and rows and rows[-1]["balance"] is None:
            amount = money(line)
            balance = round(balance + amount, 2)
            row = rows[-1]
            row["withdrawal"] = amount if amount > 0 else None
            row["deposit"] = -amount if amount < 0 else None
            row["balance"] = balance

        elif rows and rows[-1]["balance"] is None:
            # description wrapped onto another line (e.g. foreign currency details)
            rows[-1]["description"] += " " + line

    return [r for r in rows if r["balance"] is not None]


def parse_statement(text):
    """Pick the parser that matches the statement layout."""

    if MC_PERIOD_RE.search(text):
        return parse_credit_card(text)

    return parse_activity(text)


def load_pdfs(root):
    """Walk root recursively and return {pdf_path: extracted_text}."""

    texts = {}
    for dirpath, _, filenames in os.walk(root):
        for name in sorted(filenames):
            if not name.lower().endswith(".pdf"):
                continue

            path = os.path.join(str(dirpath), str(name))
            try:
                texts[path] = read_text(path)
            except Exception as e:
                print(f"Failed to read {path}: {e}")

    return texts


def save_transactions(pdf_folders: pathlib.Path,
                      output_folder: pathlib.Path,
                      transaction_type: str):
    """Save transactions to JSON and CSV files."""

    output_folder.mkdir(exist_ok=True, parents=True)
    transactions = {}
    for path, text in load_pdfs(pdf_folders).items():
        rows = parse_statement(text)
        if rows is None:
            print(f"Skipped {path}: no 'From <date> to <date>' statement period found")
            continue

        print(f"{os.path.basename(path)}: {len(rows)} transactions")

        for r in rows:
            if str(r["date"]) not in transactions:
                transactions[str(r["date"])] = []
            transactions[str(r["date"])].append(r)

    with open(output_folder / f"transactions_{transaction_type}.json", "w") as f:
        json.dump(transactions, f, default=str)

    by_year = {}
    for day in sorted(transactions):
        by_year.setdefault(day[:4], []).extend(transactions[day])

    fields = ["date", "description", "withdrawal", "deposit", "balance", "reference"]
    for year, rows in by_year.items():
        filename = f"transactions_{transaction_type}_{year}.csv"
        with open(output_folder / filename, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fields)
            writer.writeheader()
            writer.writerows(rows)
        print(f"{filename}: {len(rows)} rows")

    return transactions


def save_all_transactions(statements):
    """Save transactions for all statement types."""

    data = []
    for statement_type in statements:
        transactions = statements[statement_type]
        for date in transactions:
            for transaction in transactions[date]:
                data.append({**transaction, "statement_type": statement_type})

    data.sort(key=lambda x: x["date"])

    with open(OUTPUT_PATH / "transactions.json", "w", encoding="utf-8") as f:
        json.dump(data, f, default=str, indent=4)

    fieldnames = [
        "date",
        "description",
        "withdrawal",
        "deposit",
        "balance",
        "reference",
        "statement_type",
    ]
    with open(OUTPUT_PATH / "transactions.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(data)

    print("Total transactions:", len(data))

    return data


def save_review_transactions(transactions):
    """Save ledger entries that require manual review."""

    review = [transaction for transaction in transactions if transaction["type"] == "REVIEW"]
    with open(OUTPUT_PATH / "review_transactions.json", "w", encoding="utf-8") as file:
        json.dump(review, file, indent=4)


def process_ledger(transaction_data: list, account_types=None):
    """Classify imported rows and save a ledger and last-observed financial summary."""

    if account_types is None:
        account_types = load_account_config()
    transaction_overrides = load_transaction_overrides()

    account_names = {
        folder: "Credit Card" if kind == "Credit Card" else folder
        for folder, kind in account_types.items()
    }

    account_groups = {
        account_names[folder]: kind for folder, kind in account_types.items()
    }

    transfer_re = re.compile(r"\b(?:transfer|xfer|tfr)\b", re.I)
    payment_re = re.compile(r"\b(?:payment|pymt|paiement)\b", re.I)
    card_payment_re = re.compile(r"\bpayment\s*-\s*thank you\b", re.I)
    cash_advance_re = re.compile(r"\bwww\s+cash\s+adv/avance\s+de\s+fonds\b", re.I)
    compass_purchase_re = re.compile(r"\bcompass\s+web\b", re.I)
    insurance_income_re = re.compile(r"\binsurance\s+sunlife\s+med\s+ins\b", re.I)
    loan_payment_re = re.compile(r"\bloan\s+payment\b", re.I)
    loan_credit_re = re.compile(r"\bloan\s+credit\b", re.I)
    etransfer_re = re.compile(r"\be[\s-]?transfer\b", re.I)
    etransfer_income_re = re.compile(r"\be[\s-]?transfer\s+received\b", re.I)
    card_re = re.compile(r"\b(?:mastercard|credit card|master card)\b", re.I)
    external_transfer_re = re.compile(r"\b(?:interac|e[\s-]?transfer)\b", re.I)
    transfer_reference_re = re.compile(
        r"\bonline (?:banking transfer|transfer to deposit account)\s*-\s*(\d+)\b",
        re.I,
    )
    account_patterns = {
        "Chequing": re.compile(r"\b(?:chequing|checking)\b", re.I),
        "Savings": re.compile(r"\bsavings\b", re.I),
        "Credit Card": card_re,
    }

    # Normalize and validate rows before matching; preserve each original source row.
    records = []
    latest = {}
    for index, row in enumerate(transaction_data):
        account = account_names[row["statement_type"]]
        transaction_date = row["date"]

        if isinstance(transaction_date, datetime):
            transaction_date = transaction_date.date()

        elif isinstance(transaction_date, str):
            transaction_date = date.fromisoformat(transaction_date)

        if not isinstance(transaction_date, date):
            raise ValueError(f"Invalid date for transaction {index + 1}")

        withdrawal, deposit = row.get("withdrawal"), row.get("deposit")
        if (withdrawal is None) == (deposit is None):
            raise ValueError(
                f"Transaction {index + 1} must have exactly one withdrawal or deposit"
            )

        amount = Decimal(str(withdrawal if withdrawal is not None else deposit))
        if not amount.is_finite() or amount <= 0:
            raise ValueError(f"Invalid amount for transaction {index + 1}")

        description = row["description"]
        is_cash_advance = account == "Credit Card" and bool(cash_advance_re.search(description))
        is_transfer = bool(transfer_re.search(description)) or is_cash_advance
        is_card_payment = bool(payment_re.search(description)) and (
                account == "Credit Card" or bool(card_re.search(description))
        )
        reference = transfer_reference_re.search(description)

        records.append({
            "id": index + 1,
            "row": row,
            "account": account,
            "date": transaction_date,
            "amount": amount,
            "outgoing": withdrawal is not None,
            "override_type": None,
            "transfer_hint": is_transfer or is_card_payment,
            "transfer_reference": reference.group(1) if reference else None,
            "cash_advance": is_cash_advance,
            "purchase": (
                    account == "Credit Card"
                    and withdrawal is not None
                    and (
                            bool(compass_purchase_re.search(description))
                            or not (is_transfer or is_card_payment)
                    )
            ),
            "insurance_income": (
                    account != "Credit Card"
                    and deposit is not None
                    and bool(insurance_income_re.search(description))
            ),
            "etransfer_income": (
                    account != "Credit Card"
                    and deposit is not None
                    and bool(etransfer_income_re.search(description))
            ),
            "etransfer_expense": (
                    account != "Credit Card"
                    and withdrawal is not None
                    and bool(etransfer_re.search(description))
            ),
            "loan_expense": (
                    withdrawal is not None
                    and bool(loan_payment_re.search(description))
            ),
            "loan_income": (
                    deposit is not None
                    and bool(loan_credit_re.search(description))
            ),
            "card_income": (
                    account == "Credit Card"
                    and deposit is not None
                    and not is_card_payment
                    and not is_cash_advance
            ),
            "external_transfer": bool(external_transfer_re.search(description)),
            "mentioned_accounts": {
                name
                for name, pattern in account_patterns.items()
                if pattern.search(description)
            },
        })

        if row.get("balance") is not None:
            balance = Decimal(str(row["balance"]))
            if not balance.is_finite():
                raise ValueError(f"Invalid balance for transaction {index + 1}")

            # Credit card statements show debt as positive; the ledger uses a liability.
            if account == "Credit Card":
                balance = -balance

            if account not in latest or transaction_date >= latest[account][0]:
                latest[account] = (transaction_date, balance)

    for identity, override_type in transaction_overrides.items():
        matching = [
            record for record in records
            if (
                   record["date"],
                   record["row"]["statement_type"],
                   record["row"]["description"],
                   record["amount"],
                   "withdrawal" if record["outgoing"] else "deposit",
               ) == identity
        ]
        if len(matching) > 1:
            raise ValueError("A transaction override matches multiple source transactions")
        if not matching:
            print("Warning: a transaction override did not match a source transaction")
            continue
        matching[0]["override_type"] = override_type
        if override_type == "TRANSFER":
            matching[0]["transfer_hint"] = True

    def eligible_for_transfer(record):
        if record["override_type"] is not None:
            return record["override_type"] == "TRANSFER"
        return not any((
            record["purchase"],
            record["insurance_income"],
            record["etransfer_income"],
            record["etransfer_expense"],
            record["loan_expense"],
            record["loan_income"],
            record["card_income"],
        ))

    # Any plausible competing row prevents a match, even if its description is unclear.
    candidates = {record["id"]: [] for record in records}
    by_amount = {}
    for record in records:
        by_amount.setdefault(record["amount"], []).append(record)

    for same_amount in by_amount.values():
        for index, first in enumerate(same_amount):
            for second in same_amount[index + 1:]:
                if (
                        not eligible_for_transfer(first)
                        or not eligible_for_transfer(second)
                        or first["account"] == second["account"]
                        or first["outgoing"] == second["outgoing"]
                        or not (first["transfer_hint"] or second["transfer_hint"])
                ):
                    continue

                if abs((first["date"] - second["date"]).days) > 7:
                    continue

                candidates[first["id"]].append(second["id"])
                candidates[second["id"]].append(first["id"])

    # Reconsider unmatched rows after each round of mutually unique matches.
    by_id = {record["id"]: record for record in records}
    matched = {}
    while True:
        remaining_candidates = {
            record["id"]: [
                candidate_id
                for candidate_id in candidates[record["id"]]
                if candidate_id not in matched
            ]
            for record in records
            if record["id"] not in matched
        }
        preferred_candidates = {}
        for record_id, possible in remaining_candidates.items():
            record = by_id[record_id]
            same_day = [
                candidate_id
                for candidate_id in possible
                if by_id[candidate_id]["date"] == record["date"]
            ]
            preferred = same_day or possible
            reference = record["transfer_reference"]
            if reference and any(
                    by_id[candidate_id]["transfer_reference"] == reference
                    for candidate_id in preferred
            ):
                preferred = [
                    candidate_id
                    for candidate_id in preferred
                    if by_id[candidate_id]["transfer_reference"] in (None, reference)
                ]
            preferred_candidates[record_id] = preferred

        new_matches = {}
        for record_id, possible in preferred_candidates.items():
            if len(possible) != 1:
                continue
            record = by_id[record_id]
            other = by_id[possible[0]]
            if (preferred_candidates[other["id"]] == [record_id]
                    and record["transfer_hint"]
                    and other["transfer_hint"]
                    and not record["external_transfer"]
                    and not other["external_transfer"]
                    and (record["mentioned_accounts"] | other["mentioned_accounts"])
                    <= {
                        account_groups[account]
                        for account in (record["account"], other["account"])
                    }):
                new_matches[record_id] = other["id"]
        if not new_matches:
            break
        matched.update(new_matches)

    # Pair balanced, otherwise indistinguishable card payments in statement order.
    reference_counts = Counter(
        record["row"]["reference"]
        for record in records
        if record["row"].get("reference")
    )
    visited = set()
    order_matched = set()
    for record in records:
        if record["id"] in matched or record["id"] in visited or not remaining_candidates[record["id"]]:
            continue
        component = set()
        pending = [record["id"]]
        while pending:
            current = pending.pop()
            if current in component:
                continue
            component.add(current)
            pending.extend(remaining_candidates[current])
        visited.update(component)

        group = [by_id[record_id] for record_id in component]
        outgoing = [item for item in group if item["outgoing"]]
        incoming = [item for item in group if not item["outgoing"]]
        if (
                len(outgoing) < 2
                or len(outgoing) != len(incoming)
                or any(item["override_type"] is not None for item in group)
                or any(not item["transfer_hint"] or item["external_transfer"] for item in group)
                or len({item["account"] for item in outgoing}) != 1
                or len({item["date"] for item in outgoing}) != 1
                or len({item["date"] for item in incoming}) != 1
                or any(account_groups[item["account"]] != "Savings" for item in outgoing)
                or any(item["account"] != "Credit Card" for item in incoming)
                or any(not card_payment_re.search(item["row"]["description"]) for item in incoming)
        ):
            continue

        bank_references = [item["transfer_reference"] for item in outgoing]
        card_references = [item["row"].get("reference") for item in incoming]
        outgoing_ids = {item["id"] for item in outgoing}
        incoming_ids = {item["id"] for item in incoming}
        if (
                not all(bank_references)
                or len(set(bank_references)) != len(outgoing)
                or not all(isinstance(ref, str) and MC_REF_RE.fullmatch(ref) for ref in card_references)
                or len(set(card_references)) != len(incoming)
                or any(reference_counts[ref] != 1 for ref in card_references)
                or any(set(remaining_candidates[item["id"]]) != incoming_ids for item in outgoing)
                or any(set(remaining_candidates[item["id"]]) != outgoing_ids for item in incoming)
        ):
            continue

        for withdrawal, payment in zip(
                sorted(outgoing, key=lambda item: item["id"]),
                sorted(incoming, key=lambda item: item["id"])):
            matched[withdrawal["id"]] = payment["id"]
            matched[payment["id"]] = withdrawal["id"]
            order_matched.update((withdrawal["id"], payment["id"]))

    # Matched source rows become one transfer; uncertain rows remain for review.
    ledger = []
    monthly = {}
    used = set()
    for record in records:
        if record["id"] in used:
            continue
        other_id = matched.get(record["id"])
        other = by_id[other_id] if other_id is not None else None
        if other:
            outgoing = record if record["outgoing"] else other
            incoming = other if record["outgoing"] else record
            transaction_type = "TRANSFER"
            source_ids = sorted([record["id"], other["id"]])
            from_account, to_account = outgoing["account"], incoming["account"]
            used.add(other["id"])

        else:
            source_ids = [record["id"]]
            from_account = record["account"] if record["outgoing"] else None
            to_account = None if record["outgoing"] else record["account"]
            if record["override_type"] is not None:
                transaction_type = record["override_type"]

            elif record["purchase"] or record["etransfer_expense"] or record["loan_expense"]:
                transaction_type = "EXPENSE"

            elif (
                    record["insurance_income"]
                    or record["etransfer_income"]
                    or record["loan_income"]
                    or record["card_income"]
            ):
                transaction_type = "INCOME"

            elif (
                    record["cash_advance"]
                    or (
                            record["account"] == "Credit Card"
                            and not record["outgoing"]
                            and card_payment_re.search(record["row"]["description"])
                    )
            ):
                # The transfer is known even if the other account cannot be identified.
                transaction_type = "TRANSFER"

            elif (
                    record["transfer_hint"]
                    or candidates[record["id"]]
                    or (record["account"] == "Credit Card" and not record["outgoing"])
            ):
                transaction_type = "REVIEW"

            else:
                transaction_type = "EXPENSE" if record["outgoing"] else "INCOME"

        ledger.append({
            "id": len(ledger) + 1,
            "date": record["date"].isoformat(),
            "type": transaction_type,
            "from": from_account,
            "to": to_account,
            "amount": float(record["amount"]),
            "category": record["row"]["description"],
            "source_transaction_ids": source_ids,
        })
        if record["id"] in order_matched:
            ledger[-1]["match_method"] = "statement_order"

        used.add(record["id"])
        month = record["date"].strftime("%Y-%m")
        totals = monthly.setdefault(month, {
            "income": Decimal(0),
            "expenses": Decimal(0),
            "cash_flow": Decimal(0),
            "review_count": 0,
        })

        if transaction_type == "INCOME":
            totals["income"] += record["amount"]
        elif transaction_type == "EXPENSE":
            totals["expenses"] += record["amount"]
        elif transaction_type == "REVIEW":
            totals["review_count"] += 1

    # Cash flow follows the dates of individual bank rows, including transfers.
    for record in records:
        if record["account"] != "Credit Card":
            month = record["date"].strftime("%Y-%m")
            totals = monthly.setdefault(month, {
                "income": Decimal(0),
                "expenses": Decimal(0),
                "cash_flow": Decimal(0),
                "review_count": 0,
            })
            totals["cash_flow"] += (
                -record["amount"] if record["outgoing"] else record["amount"]
            )

    balances = {
        account: {
            "balance": float(latest[account][1]),
            "as_of": latest[account][0].isoformat(),
        }
        if account in latest else None
        for account in account_names.values()
    }
    asset_accounts = [name for name in account_names.values() if name != "Credit Card"]
    # Do not report a partial total when any asset account has no observed balance.
    cash = (
        sum((latest[account][1] for account in asset_accounts), Decimal(0))
        if all(account in latest for account in asset_accounts)
        else None
    )
    debt = latest["Credit Card"][1] if "Credit Card" in latest else None
    result = {
        "accounts": [
            {
                "name": name,
                "type": "LIABILITY" if name == "Credit Card" else "ASSET",
                **(balances[name] or {"balance": None, "as_of": None}),
            }
            for name in account_names.values()
        ],
        "source_transactions": [
            {"id": record["id"], "transaction": record["row"]}
            for record in records
        ],
        "transactions": ledger,
        "summary": {
            "total_assets": float(cash) if cash is not None else None,
            "total_liabilities": float(-debt) if debt is not None else None,
            "net_worth": float(cash + debt) if cash is not None and debt is not None else None,
            "available_cash": float(cash) if cash is not None else None,
            "monthly": {
                month: {
                    "income": float(totals["income"]),
                    "expenses": float(totals["expenses"]),
                    "net_income": float(totals["income"] - totals["expenses"]),
                    "cash_flow": float(totals["cash_flow"]),
                    "review_count": totals["review_count"],
                }
                for month, totals in sorted(monthly.items())
            },
        },
    }

    with open(OUTPUT_PATH / "ledger.json", "w", encoding="utf-8") as f:
        json.dump(result, f, default=str, indent=4)

    save_review_transactions(ledger)

    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", required=True)
    args = parser.parse_args()

    account_types = load_account_config()
    statement_types = dict.fromkeys(account_types)
    for statement_type in statement_types:
        transactions = save_transactions(
            pathlib.Path(args.folder) / statement_type,
            OUTPUT_PATH / statement_type,
            statement_type.lower(),
        )
        statement_types[statement_type] = transactions

    transactions_data = save_all_transactions(statement_types)
    process_ledger(transactions_data, account_types)
