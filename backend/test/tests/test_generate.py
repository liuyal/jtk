# ================================================================
# JTK API
# Description: FastAPI backend test script for the JTK application.
# Author: Jerry
# License: MIT
# ================================================================

import json
import logging
import os
from pathlib import Path

import pytest

from backend.app.app_def import DBTarget
from .test_base import BaseTest


@pytest.mark.order(1)
class TestActivitiesGenerate(BaseTest):

    def test_activities_generate(self, request):
        logging.info(f"--- Starting test: {request.node.name} ---")
        self.__class__.reset_db(DBTarget.ACTIVITY.value)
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

        file_folder = Path(__file__).resolve().parents[3] / "data" / "output" / "activities"
        for item in os.listdir(file_folder):
            if item.endswith(".json"):
                with open(file_folder / item, "r", encoding="utf-8") as f:
                    for i in json.load(f):
                        payload = {k: v for k, v in i.items() if k in activity_fields}
                        payload["title"] = " - ".join([i["date"], i["event_type"], i["event_name"], i["workout_type"]])
                        response = session.post(f"{self.__class__.url}/activities", json=payload)
                        assert response.status_code == 201, response.content

        logging.info(f"--- Test: {request.node.name} Complete ---")


@pytest.mark.order(2)
class TestTransactionGenerate(BaseTest):

    def test_transaction_generate(self, request):
        logging.info(f"--- Starting test: {request.node.name} ---")
        self.__class__.reset_db(DBTarget.TRANSACTION.value)
        session = self.__class__.session

        transaction_fields = {
            "date",
            "type",
            "from",
            "to",
            "amount",
            "category"
        }

        file_folder = Path(__file__).resolve().parents[3] / "data" / "output" / "transactions" / "ledger.json"
        with open(file_folder, "r", encoding="utf-8") as f:
            for i in json.load(f)["transactions"]:
                payload = {k: v for k, v in i.items() if k in transaction_fields}
                payload["transaction_type"] = payload.pop("type")
                payload["from_account"] = payload.pop("from")
                payload["to_account"] = payload.pop("to")
                payload["note"] = payload.get("category","")
                response = session.post(f"{self.__class__.url}/transactions", json=payload)
                assert response.status_code == 201, response.content

        logging.info(f"--- Test: {request.node.name} Complete ---")
