# ================================================================
# JTK Data Processing
# Description: Processing scripts for JTK application data.
# Author: Jerry
# License: MIT
# ================================================================

import csv
import datetime
import json
import os
import pathlib

import pandas as pd

OUTPUT_PATH = pathlib.Path(__file__).parent / "output" / "activities"
OUTPUT_PATH.mkdir(parents=True, exist_ok=True)


def load_sheet_info():
    """ Read SHEET_ID and SHEET_GID from the environment or a .env file. """

    if os.environ.get("SHEET_ID"):
        return os.environ["SHEET_ID"]

    env_path = pathlib.Path(__file__).parent.parent / "env" / ".env"
    if env_path.is_file():
        for line in env_path.read_text(encoding="utf-8-sig").splitlines():
            key, sep, value = line.strip().partition("=")
            if sep and key.strip() == "SHEET_ID":
                sheet_id = value.strip().strip("\"'")
                return sheet_id

    raise RuntimeError(f"SHEET_ID not found in environment or {env_path}")


def load_entries(path):
    """Load entries from a CSV file and return a list of dictionaries."""

    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.reader(f))[1:]

    entries = []
    for row in rows:
        date_str = row[0].strip()
        event_type = row[1].strip().upper()
        event_name = row[2].strip()
        workout_type = row[3].strip().upper()
        distance = row[4].strip()
        distance_unit = row[5].strip()
        labels = row[6].strip().split(",")
        note = row[7].strip()
        lookup_key = row[8].strip()
        calendar_display = row[9].strip()

        date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
        distance = float(distance)

        entry = {
            "date": date.isoformat(),
            "event_type": event_type,
            "event_name": event_name,
            "workout_type": workout_type,
            "distance": distance,
            "distance_unit": distance_unit,
            "labels": labels,
            "note": note,
            "lookup_key": lookup_key,
            "calendar_display": calendar_display
        }

        entries.append(entry)

    return entries


if __name__ == "__main__":
    sheets = {
        "2026-LOG": 1700259451,
        "2027-LOG": 257735092
    }

    sheet_id = load_sheet_info()
    for sheet_name, sheet_gid in sheets.items():
        print("+++ Processing sheet:", sheet_name, "+++")
        # Load the Google Sheet as a CSV and process it
        url = f"https://docs.google.com/spreadsheets/d/{sheet_id}/export?format=csv&gid={sheet_gid}"
        df = pd.read_csv(url, header=None, dtype=str, keep_default_na=False)

        # Save to a local CSV file
        csv_path = OUTPUT_PATH / f"{sheet_name}_tracker.csv"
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

        dst = OUTPUT_PATH / f"{sheet_name}_tracker.json"
        with open(dst, "w", encoding="utf-8") as f:
            f.write(json.dumps(rows, indent=2))
