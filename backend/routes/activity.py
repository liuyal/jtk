# ================================================================
# JTK API
# Description: FastAPI backend for the JTK application.
# Author: Jerry
# License: MIT
# ================================================================

# routes/activity.py

import datetime
import logging
import uuid
from typing import Annotated

from fastapi import (
    APIRouter,
    HTTPException,
    Path,
    Query,
    Request,
    Response,
    status
)

from backend.app.app_def import (
    API_VERSION,
    DB_COLLECTION_ACTIVITY,
    DB_NAME_ACTIVITY,
    CACHE_KEY_ACTIVITY,
    UUID_PATTERN
)
from backend.app.cache import (
    cache_get,
    cache_set,
    cache_invalidate
)
from backend.app.utility import utc_time
from backend.models.activity import (
    Activity,
    ActivityCreate,
    ActivityList,
    ActivityUpdate
)

router = APIRouter()

logger = logging.getLogger(__name__)

ActivityId = Annotated[str, Path(pattern=UUID_PATTERN)]


@router.get(f"/api/{API_VERSION}/activities",
            tags=["activity"],
            response_model=ActivityList,
            status_code=status.HTTP_200_OK)
async def get_all_activities(
        request: Request,
        limit: Annotated[int, Query(ge=1, le=1000)] = 100,
        skip: Annotated[int, Query(ge=0)] = 0,
        start_date: Annotated[datetime.date | None, Query()] = None,
        end_date: Annotated[datetime.date | None, Query()] = None):
    """ Get activities from database, optionally filtered by inclusive date range """

    if start_date and end_date and end_date < start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="end_date must be >= start_date"
        )

    date_query = {}
    if start_date:
        date_query["$gte"] = start_date.isoformat()
    if end_date:
        date_query["$lt"] = (end_date + datetime.timedelta(days=1)).isoformat()

    query = {"date": date_query} if date_query else {}

    db = request.app.state.mdb

    activities = await db.find(
        DB_NAME_ACTIVITY,
        DB_COLLECTION_ACTIVITY.name,
        query,
        skip=skip,
        limit=limit
    )

    return {
        "count": len(activities),
        "activities": activities
    }


@router.get(f"/api/{API_VERSION}/activities/{{activity_id}}",
            tags=["activity"],
            response_model=Activity,
            status_code=status.HTTP_200_OK)
async def get_activity_by_id(request: Request, activity_id: ActivityId):
    """ Get activity by id from database """

    cached_activity = cache_get(f"{CACHE_KEY_ACTIVITY}:{activity_id}")

    if cached_activity is not None:
        return cached_activity

    db = request.app.state.mdb

    activity = await db.find_one(
        DB_NAME_ACTIVITY,
        DB_COLLECTION_ACTIVITY.name,
        {"_id": activity_id}
    )

    if activity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"activity_id: {activity_id} not found"
        )

    # Update cache
    cache_set(f"{CACHE_KEY_ACTIVITY}:{activity_id}", activity)

    return activity


@router.post(f"/api/{API_VERSION}/activities",
             tags=["activity"],
             response_model=Activity,
             status_code=status.HTTP_201_CREATED)
async def create_activity(request: Request, activity: ActivityCreate):
    """Endpoint to create activity"""

    current_time = utc_time()

    db = request.app.state.mdb

    # Prepare insert data with generated _id and timestamps
    insert_data = {
        **activity.model_dump(exclude_none=True, mode="json"),
        "_id": str(uuid.uuid4()),
        "created_at": current_time,
        "updated_at": current_time
    }

    await db.create(
        DB_NAME_ACTIVITY,
        DB_COLLECTION_ACTIVITY.name,
        insert_data
    )

    return insert_data


@router.patch(f"/api/{API_VERSION}/activities/{{activity_id}}",
              tags=["activity"],
              response_model=Activity,
              status_code=status.HTTP_200_OK)
async def update_activity(request: Request,
                          activity_id: ActivityId,
                          activity_update_model: ActivityUpdate):
    """Endpoint to update activity"""

    # Prepare request data, excluding None values
    update_data = activity_update_model.model_dump(
        exclude_unset=True,
        exclude_none=True,
        mode="json"
    )

    # Reject requests with no fields to update
    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="no fields provided to update"
        )

    # Set the updated_at field to current UTC time
    update_data["updated_at"] = utc_time()

    # Get the database client from the request state
    db = request.app.state.mdb

    query = {"_id": activity_id}
    time_fields = {"start_time", "end_time"} & update_data.keys()

    # The model validator only sees the request body, so when just one of the
    # time fields is sent, check it against the stored value of the other
    if len(time_fields) == 1:
        existing = await db.find_one(
            DB_NAME_ACTIVITY,
            DB_COLLECTION_ACTIVITY.name,
            query
        )

        if existing is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"activity_id: {activity_id} not found"
            )

        start = update_data.get("start_time", existing.get("start_time"))
        end = update_data.get("end_time", existing.get("end_time"))

        if None not in (start, end) and end < start:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="end_time must be >= start_time"
            )

        # Pin the untouched time field so a concurrent change cannot slip past the check
        other = ({"start_time", "end_time"} - time_fields).pop()
        query[other] = existing.get(other)

    # Atomically update the activity and fetch the updated document
    updated_activity = await db.find_one_and_update(
        DB_NAME_ACTIVITY,
        DB_COLLECTION_ACTIVITY.name,
        update_data,
        query
    )

    if updated_activity is None:
        if len(time_fields) == 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="activity was modified concurrently, retry"
            )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"activity_id: {activity_id} not found"
        )

    # Invalidate stale cache entries; they are repopulated on next read
    cache_invalidate(f"{CACHE_KEY_ACTIVITY}:{activity_id}")

    return updated_activity


@router.delete(f"/api/{API_VERSION}/activities/{{activity_id}}",
               tags=["activity"],
               response_class=Response,
               status_code=status.HTTP_204_NO_CONTENT)
async def delete_activity(request: Request, activity_id: ActivityId):
    """Endpoint to delete activity"""

    # Get the database client from the request state
    db = request.app.state.mdb

    # Delete the activity from the database
    _, deleted_count = await db.delete_one(
        DB_NAME_ACTIVITY,
        DB_COLLECTION_ACTIVITY.name,
        {"_id": activity_id}
    )

    # If no records were deleted, raise a 404 Not Found exception
    if deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"activity_id: {activity_id} not found"
        )

    # Invalidate all activity related cache entries
    cache_invalidate(f"{CACHE_KEY_ACTIVITY}:{activity_id}")

    return Response(status_code=status.HTTP_204_NO_CONTENT)
