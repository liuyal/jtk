# ================================================================
# JTK API
# Description: FastAPI backend for the JTK application.
# Author: Jerry
# License: MIT
# ================================================================

from .activity import router as activity_router
from .root import router as root_router
from .transactions import router as transactions_router

routers = [
    root_router,
    activity_router,
    transactions_router
]
