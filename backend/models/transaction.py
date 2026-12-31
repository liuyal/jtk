# ================================================================
# JTK API
# Description: FastAPI backend for the JTK application.
# Author: Jerry
# License: MIT
# ================================================================


# model/activity.py

import datetime
from enum import Enum
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints
)

CATEGORY_MAX_LENGTH = 100
NOTE_MAX_LENGTH = 1000


class TransactionType(str, Enum):
    """Enumeration for transaction types."""
    INCOME = "INCOME"
    EXPENSE = "EXPENSE"
    TRANSFER = "TRANSFER"
    REVIEW = "REVIEW"


def _check_calendar_date(value: str) -> str:
    """Reject strings that match the pattern but are not real dates."""
    try:
        datetime.date.fromisoformat(value)
    except ValueError:
        raise ValueError("date must be a valid calendar date (YYYY-MM-DD)")
    return value


DateStr = Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$"), AfterValidator(_check_calendar_date)]
CategoryStr = Annotated[str, StringConstraints(
    strip_whitespace=True,
    min_length=1,
    max_length=CATEGORY_MAX_LENGTH
)]
Note = Annotated[str, Field(max_length=NOTE_MAX_LENGTH)]


class TransactionBase(BaseModel):
    """Client-editable transaction fields, shared by the response and create models."""

    date: DateStr
    transaction_type: TransactionType
    from_account: str | None = Field(default=None)
    to_account: str | None = Field(default=None)
    amount: float = Field(gt=0, allow_inf_nan=False)
    category: CategoryStr
    subcategory: CategoryStr | None = Field(default=None)
    note: Note


class Transaction(TransactionBase):
    """Transaction model with database-managed fields (ID and timestamps)."""
    id: str = Field(alias="_id")
    created_at: str = ""
    updated_at: str = ""
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class TransactionCreate(TransactionBase):
    """Request body for creating a transaction."""


class TransactionUpdate(TransactionBase):
    """Request body for updating a transaction."""
    date: DateStr | None = None
    transaction_type: TransactionType | None = None
    from_account: str | None = Field(default=None)
    to_account: str | None = Field(default=None)
    amount: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    category: CategoryStr | None = None
    subcategory: CategoryStr | None = None
    note: Note | None = None


class TransactionList(BaseModel):
    """Response model for a list of transactions with a count."""
    count: int = Field(ge=0, allow_inf_nan=False)
    transactions: list[Transaction]
