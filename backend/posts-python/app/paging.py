import math
from dataclasses import dataclass
from typing import Any, Mapping, Sequence

DEFAULT_SIZE = 20
MAX_SIZE = 100
MAX_PAGE = 2**31 - 1


class UnknownSortProperty(Exception):
    """Surfaces as the generic 500, as in Java (J1)."""


@dataclass(frozen=True)
class SortOrder:
    property: str
    column: Any
    descending: bool

    def clause(self):
        return self.column.desc() if self.descending else self.column.asc()


@dataclass(frozen=True)
class PageRequest:
    page: int
    size: int
    orders: tuple[SortOrder, ...]

    @property
    def offset(self) -> int:
        return self.page * self.size

    def clauses(self) -> list:
        return [order.clause() for order in self.orders]

    @classmethod
    def from_query(
        cls,
        page: str | None,
        size: str | None,
        sort: Sequence[str],
        allowed: Mapping[str, Any],
        default_sort: Sequence[str] = (),
    ) -> "PageRequest":
        orders = _parse_orders(sort, allowed) or _parse_orders(default_sort, allowed)
        return cls(_page_number(page), _page_size(size), orders)


def _page_number(raw: str | None) -> int:
    value = _to_int(raw)
    # Java parses an int, so larger values fall back to 0
    return value if value is not None and 0 <= value <= MAX_PAGE else 0


def _page_size(raw: str | None) -> int:
    value = _to_int(raw)
    if value is None or value < 1:
        return DEFAULT_SIZE
    return min(value, MAX_SIZE)


def _to_int(raw: str | None) -> int | None:
    try:
        return int(raw) if raw is not None else None
    except ValueError:
        return None


def _parse_orders(specs: Sequence[str], allowed: Mapping[str, Any]) -> tuple[SortOrder, ...]:
    return tuple(order for spec in specs if spec.strip() for order in _sort_orders(spec, allowed))


def _sort_orders(spec: str, allowed: Mapping[str, Any]) -> list[SortOrder]:
    """Spring's format: every comma-separated token is a property, except a trailing asc/desc."""
    tokens = [token.strip() for token in spec.split(",")]
    direction = tokens[-1].lower()
    if direction in ("asc", "desc"):
        tokens = tokens[:-1]
    orders = []
    for name in filter(None, tokens):
        if name not in allowed:
            raise UnknownSortProperty(f"No property '{name}' found")
        orders.append(SortOrder(name, allowed[name], direction == "desc"))
    return orders


def page_json(items: Sequence[Any], total: int, request: PageRequest) -> dict[str, Any]:
    total_pages = math.ceil(total / request.size)
    sorted_ = bool(request.orders)
    sort = {"empty": not sorted_, "sorted": sorted_, "unsorted": not sorted_}
    return {
        "content": list(items),
        "pageable": {
            "pageNumber": request.page,
            "pageSize": request.size,
            "sort": sort,
            "offset": request.offset,
            "paged": True,
            "unpaged": False,
        },
        "last": request.page + 1 >= total_pages,
        "totalPages": total_pages,
        "totalElements": total,
        "first": request.page == 0,
        "size": request.size,
        "number": request.page,
        "sort": sort,
        "numberOfElements": len(items),
        "empty": len(items) == 0,
    }
