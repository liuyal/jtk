# ================================================================
# JFT API
# Description: FastAPI backend test script for the JFT application.
# Author: Jerry
# License: MIT
# ================================================================

import json
import logging
from pathlib import Path

import pytest

from .test_base import BaseTest


@pytest.mark.order(1)
class TestJftTMGenerate(BaseTest):

    def test_generate_data(self, request):
        logging.info(f"--- Starting test: {request.node.name} ---")
        self.__class__.reset_db()
        session = self.__class__.session

        activity_fields = {
            "date",
            "event_type",
            "event_name",
            "workout_type",
            "distance",
            "distance_unit",
            "labels",
            "note",
            "start_time",
            "end_time",
            "elevation_gain",
            "elevation_gain_unit"
        }

        file = Path(__file__).resolve().parents[3] / "data" / "output" / "2026-LOG_tracker.json"
        with open(file, "r", encoding="utf-8") as f:
            for item in json.load(f):
                # Drop tracker-only keys (e.g. lookup_key, calendar_display) the API rejects
                payload = {k: v for k, v in item.items() if k in activity_fields}
                payload["title"] = " - ".join(
                    p for p in (item["date"], item["event_type"], item["event_name"], item["workout_type"]) if p
                )
                print(item)
                response = session.post(f"{self.__class__.url}/activities", json=payload)
                assert response.status_code == 201, response.content

        logging.info(f"--- Test: {request.node.name} Complete ---")
