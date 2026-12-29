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
from datetime import date, datetime
from decimal import Decimal
from itertools import product

from pypdf import PdfReader

MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec"
AMOUNT = r"-?[\d,]+\.\d{2}"
PERIOD_RE = re.compile(r"From (\w+ \d{1,2}, \d{4}) to (\w+ \d{1,2}, \d{4})")
OPENING_RE = re.compile(rf"Opening Balance\s+(\$?{AMOUNT})")
DATE_RE = re.compile(rf"^(\d{{1,2}}) ({MONTHS})\s+(.*)$")
TWO_RE = re.compile(rf"^(.*?)\s*({AMOUNT})\s+({AMOUNT})$")
ONE_RE = re.compile(rf"^(.*?\S)\s+({AMOUNT})$")
PAGE_NOISE_RE = re.compile(r"^(\d+ of \d+|Please check this Account Statement|Details of your account activity)")
MC_PERIOD_RE = re.compile(rf"STATEMENT FROM ({MONTHS.upper()}) \d{{1,2}}(?:, \d{{4}})? TO ({MONTHS.upper()}) \d{{1,2}}, (\d{{4}})")
MC_PREV_RE = re.compile(r"PREVIOUS ACCOUNT BALANCE\s+(-?\$?[\d,]+\.\d{2})", re.I)
MC_HEADER_RE = re.compile(r"^(TRANSACTION POSTING ACTIVITY|DATE ACTIVITY DESCRIPTION)")
MC_TXN_RE = re.compile(rf"^({MONTHS.upper()}) (\d{{1,2}}) ({MONTHS.upper()}) (\d{{1,2}}) (.*)$")
MC_AMOUNT_RE = re.compile(r"^-?\$[\d,]+\.\d{2}$")
MC_REF_RE = re.compile(r"^\d{15,}$")
MC_NOISE_RE = re.compile(r"^(\d+ OF \d+$|STATEMENT FROM|RBC.{0,3} .*Mastercard|\d{4} \d{2}\*\* |.* - (PRIMARY|AUTHORIZED))")

OUTPUT_PATH = pathlib.Path(__file__).parent / "output" / "transactions"
OUTPUT_PATH.mkdir(parents=True, exist_ok=True)


def money(s):
    """Convert a string like '$1,234.56' to a float."""

    return float(s.replace("$", "").replace(",", ""))


def read_text(path):
    """Extract text from a PDF file."""

    reader = PdfReader(path)
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def resolve_group(group, balance, new_balance):
    """Pick deposit/withdrawal for same-day rows so they add up to the balance change."""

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

    # inside page header/footer text between table pages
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
            in_table = False
            continue
        if not in_table:
            continue

        m = DATE_RE.match(line)
        if m:
            day, mon, line = int(m.group(1)), m.group(2), m.group(3)
            month = datetime.strptime(mon, "%b").month
            # statement may span a year boundary (Dec -> Jan)
            date = datetime(start.year if month >= start.month else end.year, month, day).date()

        if m:
            noise = False

        two = TWO_RE.match(line)
        one = ONE_RE.match(line)
        if two or one:
            noise = False
            t = two or one
            row = {"date": date, "description": t.group(1).strip(), "amount": money(t.group(2))}
            rows.append(row)
            group.append(row)
            if two:
                new_balance = money(two.group(3))
                resolve_group(group, balance, new_balance)
                balance = new_balance
                group = []
        elif rows and line and not noise:
            # description wrapped onto another line
            rows[-1]["description"] += " " + line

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
            # statement may span a year boundary (Dec -> Jan)
            year = end_year - 1 if month > end_month else end_year
            date = datetime(year, month, int(m.group(2))).date()
            rows.append({"date": date, "description": m.group(5).strip(),
                         "withdrawal": None, "deposit": None, "balance": None})
        elif MC_AMOUNT_RE.match(line) and rows and rows[-1]["balance"] is None:
            amount = money(line)
            balance = round(balance + amount, 2)
            row = rows[-1]
            row["withdrawal"] = amount if amount > 0 else None
            row["deposit"] = -amount if amount < 0 else None
            row["balance"] = balance
        elif rows and rows[-1]["balance"] is None and not MC_REF_RE.match(line):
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

    fields = ["date", "description", "withdrawal", "deposit", "balance"]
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

    fieldnames = ["date", "description", "withdrawal", "deposit", "balance", "statement_type"]
    with open(OUTPUT_PATH / "transactions.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(data)

    print("Total transactions:", len(data))

    return data


def process_ledger(transaction_data: list):
    """Classify imported rows and save a ledger and last-observed financial summary."""

    account_names = {"Chequing": "Chequing", "Savings": "Savings", "MasterCard": "Credit Card"}
    transfer_re = re.compile(r"\b(?:transfer|xfer|tfr)\b", re.I)
    payment_re = re.compile(r"\b(?:payment|pymt|paiement)\b", re.I)
    card_re = re.compile(r"\b(?:mastercard|credit card|master card)\b", re.I)
    external_transfer_re = re.compile(r"\b(?:interac|e[\s-]?transfer)\b", re.I)
    account_patterns = {
        "Chequing": re.compile(r"\b(?:chequing|checking)\b", re.I),
        "Savings": re.compile(r"\bsavings\b", re.I),
        "Credit Card": card_re,
    }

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
            raise ValueError(f"Transaction {index + 1} must have exactly one withdrawal or deposit")
        amount = Decimal(str(withdrawal if withdrawal is not None else deposit))
        if not amount.is_finite() or amount <= 0:
            raise ValueError(f"Invalid amount for transaction {index + 1}")

        description = row["description"]
        is_transfer = bool(transfer_re.search(description))
        is_card_payment = bool(payment_re.search(description)) and (
                account == "Credit Card" or bool(card_re.search(description))
        )

        records.append({
            "id": index + 1, "row": row, "account": account, "date": transaction_date,
            "amount": amount, "outgoing": withdrawal is not None,
            "transfer_hint": is_transfer or is_card_payment,
            "external_transfer": bool(external_transfer_re.search(description)),
            "mentioned_accounts": {
                name for name,
                pattern in account_patterns.items()
                if pattern.search(description)},
        })

        if row.get("balance") is not None:
            balance = Decimal(str(row["balance"]))
            if not balance.is_finite():
                raise ValueError(f"Invalid balance for transaction {index + 1}")
            if account == "Credit Card":
                balance = -balance
            if account not in latest or transaction_date >= latest[account][0]:
                latest[account] = (transaction_date, balance)

    # Any plausible competing row prevents an automatic match, even if its description is unclear.
    candidates = {record["id"]: [] for record in records}
    by_amount = {}
    for record in records:
        by_amount.setdefault(record["amount"], []).append(record)
    for same_amount in by_amount.values():
        for index, first in enumerate(same_amount):
            for second in same_amount[index + 1:]:
                if (first["account"] == second["account"]
                        or first["outgoing"] == second["outgoing"]
                        or abs((first["date"] - second["date"]).days) > 3
                        or not (first["transfer_hint"] or second["transfer_hint"])):
                    continue
                candidates[first["id"]].append(second["id"])
                candidates[second["id"]].append(first["id"])

    by_id = {record["id"]: record for record in records}
    matched = {}
    for record in records:
        possible = candidates[record["id"]]
        if len(possible) != 1:
            continue
        other = by_id[possible[0]]
        if (candidates[other["id"]] == [record["id"]]
                and record["transfer_hint"] and other["transfer_hint"]
                and not record["external_transfer"] and not other["external_transfer"]
                and (record["mentioned_accounts"] | other["mentioned_accounts"])
                <= {record["account"], other["account"]}):
            matched[record["id"]] = other["id"]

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
            if record["transfer_hint"] or candidates[record["id"]] or (
                    record["account"] == "Credit Card" and not record["outgoing"]):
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
        used.add(record["id"])
        month = record["date"].strftime("%Y-%m")
        totals = monthly.setdefault(month, {"income": Decimal(0), "expenses": Decimal(0),
                                            "cash_flow": Decimal(0), "review_count": 0})
        if transaction_type == "INCOME":
            totals["income"] += record["amount"]
        elif transaction_type == "EXPENSE":
            totals["expenses"] += record["amount"]
        elif transaction_type == "REVIEW":
            totals["review_count"] += 1

    for record in records:
        if record["account"] != "Credit Card":
            month = record["date"].strftime("%Y-%m")
            totals = monthly.setdefault(month, {"income": Decimal(0), "expenses": Decimal(0),
                                                "cash_flow": Decimal(0), "review_count": 0})
            totals["cash_flow"] += -record["amount"] if record["outgoing"] else record["amount"]

    balances = {
        account: {"balance": float(latest[account][1]), "as_of": latest[account][0].isoformat()}
        if account in latest else None
        for account in account_names.values()
    }
    cash = (latest["Chequing"][1] + latest["Savings"][1]
            if "Chequing" in latest and "Savings" in latest else None)
    debt = latest["Credit Card"][1] if "Credit Card" in latest else None
    result = {
        "accounts": [
            {"name": name, "type": "LIABILITY" if name == "Credit Card" else "ASSET",
             **(balances[name] or {"balance": None, "as_of": None})}
            for name in account_names.values()
        ],
        "source_transactions": [{"id": record["id"], "transaction": record["row"]} for record in records],
        "transactions": ledger,
        "summary": {
            "total_assets": float(cash) if cash is not None else None,
            "total_liabilities": float(-debt) if debt is not None else None,
            "net_worth": float(cash + debt) if cash is not None and debt is not None else None,
            "available_cash": float(cash) if cash is not None else None,
            "monthly": {
                month: {"income": float(totals["income"]), "expenses": float(totals["expenses"]),
                        "net_income": float(totals["income"] - totals["expenses"]),
                        "cash_flow": float(totals["cash_flow"]),
                        "review_count": totals["review_count"]}
                for month, totals in sorted(monthly.items())
            },
        },
    }
    with open(OUTPUT_PATH / "ledger.json", "w", encoding="utf-8") as f:
        json.dump(result, f, default=str, indent=4)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--folder", required=True)
    args = parser.parse_args()

    statement_types = {"Savings": {}, "Chequing": {}, "MasterCard": {}}
    for statement_type in statement_types:
        transactions = save_transactions(
            pathlib.Path(args.folder) / statement_type,
            OUTPUT_PATH / statement_type,
            statement_type.lower()
        )
        statement_types[statement_type] = transactions

    transactions_data = save_all_transactions(statement_types)
    process_ledger(transactions_data)
