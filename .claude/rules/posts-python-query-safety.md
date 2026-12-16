---
paths:
  - "backend/posts-python/app/**"
---

# posts-python: input validation, queries, domain scoping

The Python version of [posts-query-safety.md](posts-query-safety.md).

- **Validate input at the boundary.** Declare request bodies as Pydantic
  models (`schemas/`, built on `ApiModel`, with `NotBlank` and `Field`
  limits). Don't validate by hand inside a handler.
- **Bind every parameter.** Use SQLAlchemy expressions, or `text()` with
  `:name` parameters. Never format request data into a SQL string.
- **Scope every query to the request's domain.** A handler that touches
  domain-scoped data takes `domain: CurrentDomain`. Don't read `X-Domain`
  yourself. Filter every new query on `domain.id`. A lookup by id must not
  return a row from another domain: it is a `NotFoundException`, as in
  `repositories/lookups.py` (`get_post_type`).
- **Sort only by allow-listed columns.** `PageRequest.from_query` takes an
  `allowed` map of property to column. Never put request text in an
  `ORDER BY`.
