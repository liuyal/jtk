# ================================================================
# JTK API
# Description: FastAPI backend for the JTK application.
# Author: Jerry
# License: MIT
# ================================================================

# app/app_def.py

import os
import pathlib
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional

from dotenv import load_dotenv

UUID_PATTERN = r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"


class DBTarget(str, Enum):
    ACTIVITY = "ACTIVITY"
    TRANSACTION = "TRANSACTION"
    ALL = "ALL"


@dataclass
class DBIndex:
    keys: list[tuple[str, int]]
    index_name: str


@dataclass
class DBCollection:
    name: str
    schema: Optional[dict] = field(default_factory=dict)
    index: Optional[DBIndex] = None


@dataclass
class DB:
    name: str
    collections: list[DBCollection]


# Global Constants
API_VERSION = "v1"
CACHE_MAX_SIZE = 256
CACHE_TTL_SECONDS = 60

# Directories
ROOT_DIR = pathlib.Path(__file__).parents[2]
BACKEND_DIR = pathlib.Path(__file__).parents[1]
TMP_DIR = BACKEND_DIR / 'tmp'
TMP_DIR.mkdir(parents=True, exist_ok=True)

# Load environment variables from .env file
if not (ROOT_DIR / 'env' / '.env').exists():
    raise Exception("Environment file .env not found in env directory.")
load_dotenv(ROOT_DIR / 'env' / '.env')

# MongoDB Connection Details
MONGODB_HOST = os.getenv("MONGODB_HOST", "localhost").strip()
MONGODB_PORT = os.getenv("MONGODB_PORT", "27017").strip()
MONGODB_USER = os.getenv("MONGODB_USER", "admin").strip()
MONGODB_PASS = os.getenv("MONGODB_PASS", "password").strip()
MONGODB_URL = f"mongodb://{MONGODB_USER}:{MONGODB_PASS}@{MONGODB_HOST}:{MONGODB_PORT}"

# DB Constants
DB_CORE = "jtk"
DB_NAME_ACTIVITY = f"{DB_CORE}-activity"
DB_NAME_TRANSACTION = f"{DB_CORE}-transaction"
DB_RESET_TOKEN = os.getenv("MONGODB_RESET_TOKEN", "default").strip()

# DB COLLECTIONS
DB_COLLECTION_ACTIVITY = DBCollection(name="activity")
DB_COLLECTION_TRANSACTION = DBCollection(name="transaction")

# DB dataclass instances
DB_ACTIVITY = DB(
    name=DB_NAME_ACTIVITY,
    collections=[DB_COLLECTION_ACTIVITY]
)
DB_TRANSACTION = DB(
    name=DB_NAME_TRANSACTION,
    collections=[DB_COLLECTION_TRANSACTION]
)

# DB Mapping
DB_ALL = [DB_ACTIVITY, DB_TRANSACTION]

# Cache Constants
CACHE_KEY_ACTIVITY = "activity:"
CACHE_KEY_TRANSACTION = "transaction:"
