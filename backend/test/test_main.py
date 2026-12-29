# ================================================================
# JTK API
# Description: FastAPI backend test script for the JTK application.
# Author: Jerry
# License: MIT
# ================================================================

from tests.test_generate import (
    TestActivitiesGenerate,
    TestTransactionGenerate
)

if __name__ == '__main__':
    activity_test = TestActivitiesGenerate()
    transaction_test = TestTransactionGenerate()
