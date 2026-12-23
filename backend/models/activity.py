# ================================================================
# JFT API
# Description: FastAPI backend for the JFT application.
# Author: Jerry
# License: MIT
# ================================================================

# model/tracker.py

from pydantic import BaseModel, ConfigDict, Field, model_validator

DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"


class TimeRangeMixin(BaseModel):
    """Mixin model for time range with start and end times."""
    start_time: int | None = None
    end_time: int | None = None

    @model_validator(mode="after")
    def check_time_order(self):
        """Validate that end_time is greater than or equal to start_time."""
        start, end = self.start_time, self.end_time
        if None not in (start, end) and end < start:
            raise ValueError("end_time must be >= start_time")
        return self


class ActivityBase(TimeRangeMixin):
    """Base model for activity with common fields."""
    workout_type: str
    title: str
    event: str | None = None
    date: str = Field(pattern=DATE_PATTERN)
    created_at: str | None = None
    updated_at: str | None = None
    distance: float = Field(gt=0)
    distance_unit: str = Field(default="km", pattern=r"^(km|mi)$")
    elevation_gain: float | None = None
    elevation_gain_unit: str | None = Field(default=None, pattern=r"^(m|ft)$")
    duration: float | None = Field(default=None, gt=0)
    model_config = ConfigDict(extra="forbid")


class Activity(ActivityBase):
    """Activity model with an ID field for database representation."""
    id: str = Field(alias="_id")
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class ActivityList(BaseModel):
    """Response model for a list of activities with a count."""
    count: int
    activities: list[Activity]


class ActivityCreate(ActivityBase):
    """Request body for creating an activity."""


class ActivityUpdate(TimeRangeMixin):
    """Request body for updating an activity."""
    workout_type: str | None = None
    title: str | None = None
    event: str | None = None
    date: str | None = Field(default=None, pattern=DATE_PATTERN)
    created_at: str | None = None
    updated_at: str | None = None
    distance: float | None = Field(default=None, gt=0)
    distance_unit: str | None = Field(default=None, pattern=r"^(km|mi)$")
    elevation_gain: float | None = Field(default=None, ge=0)
    elevation_gain_unit: str | None = Field(default=None, pattern=r"^(m|ft)$")
    duration: float | None = Field(default=None, gt=0)
    model_config = ConfigDict(extra="forbid")
