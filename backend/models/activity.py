# ================================================================
# JFT API
# Description: FastAPI backend for the JFT application.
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
    StringConstraints,
    model_validator
)

TITLE_MAX_LENGTH = 100
EVENT_NAME_MAX_LENGTH = 100
NOTE_MAX_LENGTH = 1000
LABEL_MAX_LENGTH = 30
LABELS_MAX_ITEMS = 20


class EventType(str, Enum):
    """Enumeration for event types."""
    TRAIN = "TRAIN"
    RACE = "RACE"


class WorkoutType(str, Enum):
    """Enumeration for workout types."""
    RUN = "RUN"
    BIKE = "BIKE"
    SWIM = "SWIM"
    HIKE = "HIKE"
    OTHER = "OTHER"


def _check_calendar_date(value: str) -> str:
    """Reject strings that match the pattern but are not real dates."""
    try:
        datetime.date.fromisoformat(value)
    except ValueError:
        raise ValueError("date must be a valid calendar date (YYYY-MM-DD)")
    return value


DateStr = Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$"), AfterValidator(_check_calendar_date)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=TITLE_MAX_LENGTH)]
EventName = Annotated[str, Field(max_length=EVENT_NAME_MAX_LENGTH)]
Note = Annotated[str, Field(max_length=NOTE_MAX_LENGTH)]
Labels = Annotated[list[Annotated[str, Field(max_length=LABEL_MAX_LENGTH)]], Field(max_length=LABELS_MAX_ITEMS)]
DistanceUnit = Annotated[str, Field(pattern=r"^(km|mi)$")]
ElevationUnit = Annotated[str, Field(pattern=r"^(m|ft)$")]


class TimeOrderMixin(BaseModel):
    """Validates that end_time is not before start_time when both are given."""

    start_time: int | None = Field(default=None, ge=0)
    end_time: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def check_time_order(self):
        """Validate that end_time is greater than or equal to start_time."""
        start, end = self.start_time, self.end_time
        if None not in (start, end) and end < start:
            raise ValueError("end_time must be >= start_time")
        return self


class ActivityBase(TimeOrderMixin):
    """Client-editable activity fields, shared by the response and create models."""

    title: Title
    date: DateStr
    event_type: EventType
    event_name: EventName = ""
    workout_type: WorkoutType
    distance: float = Field(gt=0, allow_inf_nan=False)
    distance_unit: DistanceUnit = "km"
    labels: Labels = Field(default_factory=list)
    note: Note = ""
    elevation_gain: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    elevation_gain_unit: ElevationUnit | None = None
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def check_elevation_unit(self):
        """Reject a unit without a gain; default the unit to metres when a gain is given."""
        if self.elevation_gain is None and self.elevation_gain_unit is not None:
            raise ValueError("elevation_gain_unit requires elevation_gain")
        if self.elevation_gain is not None and self.elevation_gain_unit is None:
            self.elevation_gain_unit = "m"
        return self


class Activity(ActivityBase):
    """Activity model with database-managed fields (ID and timestamps)."""
    id: str = Field(alias="_id")
    created_at: str = ""
    updated_at: str = ""
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class ActivityCreate(ActivityBase):
    """Request body for creating an activity."""


class ActivityUpdate(TimeOrderMixin):
    """Request body for partially updating an activity; every field is optional."""
    title: Title | None = None
    date: DateStr | None = None
    event_type: EventType | None = None
    event_name: EventName | None = None
    workout_type: WorkoutType | None = None
    distance: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    distance_unit: DistanceUnit | None = None
    labels: Labels | None = None
    note: Note | None = None
    elevation_gain: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    elevation_gain_unit: ElevationUnit | None = None
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def check_elevation_unit(self):
        """Reject a unit sent without a gain; a gain alone keeps the stored unit."""
        if self.elevation_gain is None and self.elevation_gain_unit is not None:
            raise ValueError("elevation_gain_unit requires elevation_gain")
        return self


class ActivityList(BaseModel):
    """Response model for a list of activities with a count."""
    count: int
    activities: list[Activity]
