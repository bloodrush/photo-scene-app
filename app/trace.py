from __future__ import annotations

import json
import sys
from typing import Any


def log_trace(record: dict[str, Any]) -> None:
    print(json.dumps({"_log": "trace", **record}), file=sys.stdout, flush=True)


def log_feedback(record: dict[str, Any]) -> None:
    print(json.dumps({"_log": "feedback", **record}), file=sys.stdout, flush=True)
