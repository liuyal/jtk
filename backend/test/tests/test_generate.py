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

        file = Path(__file__).resolve().parents[3] / "data" / "output" / "2026-LOG_tracker.json"
        with open(file, "r", encoding="utf-8") as f:
            for item in json.load(f):
                if item["distance"] > 0:
                    item["title"] = f"{item['date']} - {item['event']} - {item['workout_type']}"
                    item["distance_unit"] = item.pop("unit")
                    response = session.post(f"{self.__class__.url}/activities", json=item)
                    assert response.status_code == 201, response.content

        logging.info(f"--- Test: {request.node.name} Complete ---")
