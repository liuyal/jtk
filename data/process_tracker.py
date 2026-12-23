import csv
import datetime
import json
import os
import pathlib
import re

import pandas as pd

DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}$")


def load_sheet_info(env_path=None):
    """ Read SHEET_ID and SHEET_GID from the environment or a .env file. """

    sheet_id = None
    sheet_gid = None

    if os.environ.get("SHEET_ID") and os.environ.get("SHEET_GID"):
        return os.environ["SHEET_ID"], os.environ["SHEET_GID"]

    env_path = pathlib.Path(env_path) if env_path else pathlib.Path(__file__).parent.parent / "env" / ".env"
    if env_path.is_file():
        for line in env_path.read_text(encoding="utf-8-sig").splitlines():
            key, sep, value = line.strip().partition("=")
            if sep and key.strip() == "SHEET_ID":
                sheet_id = value.strip().strip("\"'")
            if sep and key.strip() == "SHEET_GID":
                sheet_gid = value.strip().strip("\"'")

        if sheet_id and sheet_gid:
            return sheet_id, sheet_gid

    raise RuntimeError(f"SHEET_ID and SHEET_GID not found in environment or {env_path}")


def load_entries(path):
    """ Every date from Jan 1 up to today gets at least one entry;
        days without a log row are type None, distance 0.
    """

    with open(path, newline="", encoding="utf-8") as f:
        # skip header row
        rows = list(csv.reader(f))[1:]

    today = datetime.date.today()
    by_date = {}
    for row in rows:
        row = (row + [""] * 5)[:5]
        date, event, workout_type, distance, unit = (c.strip() for c in row)
        if not DATE_RE.match(date) or date > today.isoformat():
            continue

        try:
            distance = float(distance)

        except ValueError:
            distance = 0.0

        by_date.setdefault(date, []).append(
            {
                "date": date,
                "workout_type": workout_type or None,
                "event": event,
                "distance": distance,
                "unit": unit.lower() or "km"
            }
        )

    entries = []
    if by_date:
        day = datetime.date.fromisoformat(min(by_date))
        while day <= today:
            date = day.isoformat()
            entries.extend(by_date.get(date) or [
                {
                    "date": date,
                    "workout_type": None,
                    "event": "",
                    "distance": 0.0,
                    "unit": "km"
                }
            ])
            day += datetime.timedelta(days=1)

    return entries


if __name__ == "__main__":
    sheets = ["2026-LOG"]
    sheet_id, _ = load_sheet_info()

    for sheet_name in sheets:
        # Load the Google Sheet as a CSV and process it
        url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&sheet={sheet_name}&headers=0"
        df = pd.read_csv(url, header=None, dtype=str, keep_default_na=False)

        # Save to a local CSV file
        output_path = pathlib.Path(__file__).parent / "output"
        output_path.mkdir(parents=True, exist_ok=True)
        csv_path = output_path / f"{sheet_name}_tracker.csv"
        df.to_csv(csv_path, index=False, header=False)

        rows = load_entries(csv_path)

        run_total = sum([i.get("distance", 0) for i in rows if i.get("workout_type", "") != "BIKE"])
        run_sessions = len([i for i in rows if i.get("workout_type", "") != "BIKE"])
        print("Total RUN Distance:", run_total)
        print("Total RUN Sessions:", run_sessions)
        print("Average RUN Distance:", round(run_total / run_sessions, 2) if run_sessions > 0 else 0)

        bike_total = sum([i.get("distance", 0) for i in rows if i.get("workout_type", "") == "BIKE"])
        bike_sessions = len([i for i in rows if i.get("workout_type", "") == "BIKE"])
        print("Total BIKE Distance:", bike_total)
        print("Total BIKE Sessions:", bike_sessions)
        print("Average BIKE Distance:", round(bike_total / bike_sessions, 2) if bike_sessions > 0 else 0)

        print("Total Distance:", run_total + bike_total)
        print("Total Sessions:", len(rows))

        dst = output_path / f"{sheet_name}_tracker.json"
        with open(dst, "w", encoding="utf-8") as f:
            f.write(json.dumps(rows, indent=2))
