from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Route


ROUTE_SORT_STEP = 1000


def next_route_sort_order(db: Session) -> int:
    current = db.scalar(select(func.max(Route.sort_order))) or 0
    return current + ROUTE_SORT_STEP
