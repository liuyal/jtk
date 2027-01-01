# ================================================================
# JTK API
# Description: FastAPI backend for the JTK application.
# Author: Jerry
# License: MIT
# ================================================================

# routes/transactions.py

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
    UUID_PATTERN,
    DB_NAME_TRANSACTION,
    DB_COLLECTION_TRANSACTION,
    CACHE_KEY_TRANSACTION
)
from backend.app.cache import (
    cache_get,
    cache_set,
    cache_invalidate
)
from backend.app.utility import utc_time
from backend.models.transaction import (
    Transaction,
    TransactionList,
    TransactionCreate,
    TransactionUpdate
)

router = APIRouter()

logger = logging.getLogger(__name__)

TransactionId = Annotated[str, Path(pattern=UUID_PATTERN)]


@router.get(f"/api/{API_VERSION}/transactions",
            tags=["transaction"],
            response_model=TransactionList,
            status_code=status.HTTP_200_OK)
async def get_all_transactions(
        request: Request,
        limit: Annotated[int, Query(ge=1, le=1000)] = 100,
        skip: Annotated[int, Query(ge=0)] = 0,
        start_date: Annotated[datetime.date | None, Query()] = None,
        end_date: Annotated[datetime.date | None, Query()] = None):
    """ Get transactions from database, optionally filtered by inclusive date range """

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

    transactions = await db.find(
        DB_NAME_TRANSACTION,
        DB_COLLECTION_TRANSACTION.name,
        query,
        skip=skip,
        limit=limit
    )

    return {
        "count": len(transactions),
        "transactions": transactions
    }


@router.get(f"/api/{API_VERSION}/transactions/{{transaction_id}}",
            tags=["transaction"],
            response_model=Transaction,
            status_code=status.HTTP_200_OK)
async def get_transaction_by_id(request: Request, transaction_id: TransactionId):
    """ Get transaction by id from database """

    cached_transaction = cache_get(f"{CACHE_KEY_TRANSACTION}:{transaction_id}")

    if cached_transaction is not None:
        return cached_transaction

    db = request.app.state.mdb

    transaction = await db.find_one(
        DB_NAME_TRANSACTION,
        DB_COLLECTION_TRANSACTION.name,
        {"_id": transaction_id}
    )

    if transaction is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"transaction_id: {transaction_id} not found"
        )

    # Update cache
    cache_set(f"{CACHE_KEY_TRANSACTION}:{transaction_id}", transaction)

    return transaction


@router.post(f"/api/{API_VERSION}/transactions",
             tags=["transaction"],
             response_model=Transaction,
             status_code=status.HTTP_201_CREATED)
async def create_transaction(request: Request, transaction: TransactionCreate):
    """Endpoint to create transaction"""

    current_time = utc_time()

    db = request.app.state.mdb

    # Prepare insert data with generated _id and timestamps
    insert_data = {
        **transaction.model_dump(exclude_none=True, mode="json"),
        "_id": str(uuid.uuid4()),
        "created_at": current_time,
        "updated_at": current_time
    }

    await db.create(
        DB_NAME_TRANSACTION,
        DB_COLLECTION_TRANSACTION.name,
        insert_data
    )

    return insert_data


@router.patch(f"/api/{API_VERSION}/transactions/{{transaction_id}}",
              tags=["transaction"],
              response_model=Transaction,
              status_code=status.HTTP_200_OK)
async def update_transaction(request: Request,
                             transaction_id: TransactionId,
                             transaction_update_model: TransactionUpdate):
    """Endpoint to update transaction"""

    # Prepare request data, excluding None values
    update_data = transaction_update_model.model_dump(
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

    query = {"_id": transaction_id}

    # Atomically update the transaction and fetch the updated document
    updated_transaction = await db.find_one_and_update(
        DB_NAME_TRANSACTION,
        DB_COLLECTION_TRANSACTION.name,
        update_data,
        query
    )

    if updated_transaction is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"transaction_id: {transaction_id} not found"
        )

    # Invalidate stale cache entries; they are repopulated on next read
    cache_invalidate(f"{CACHE_KEY_TRANSACTION}:{transaction_id}")

    return updated_transaction


@router.delete(f"/api/{API_VERSION}/transactions/{{transaction_id}}",
               tags=["transaction"],
               response_class=Response,
               status_code=status.HTTP_204_NO_CONTENT)
async def delete_transaction(request: Request, transaction_id: TransactionId):
    """Endpoint to delete transaction"""

    # Get the database client from the request state
    db = request.app.state.mdb

    # Delete the transaction from the database
    _, deleted_count = await db.delete_one(
        DB_NAME_TRANSACTION,
        DB_COLLECTION_TRANSACTION.name,
        {"_id": transaction_id}
    )

    # If no records were deleted, raise a 404 Not Found exception
    if deleted_count == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"transaction_id: {transaction_id} not found"
        )

    # Invalidate all transaction related cache entries
    cache_invalidate(f"{CACHE_KEY_TRANSACTION}:{transaction_id}")

    return Response(status_code=status.HTTP_204_NO_CONTENT)
