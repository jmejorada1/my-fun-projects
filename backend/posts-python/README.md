# posts-python

A Python (FastAPI) version of the `backend/posts` API, built in phases.
The design, phases and decided questions are in the
[implementation plan](../../docs/specs/backend-posts-python/implementation-plan.md).
Java stays the reference implementation.

**Status: Phase 3.** The lookups (`/domains`, `/resource-categories`,
`/post-types`), `/resources`, `/dev/users` and `/rankings` work. Posts
and flags arrive in Phase 4. Don't switch a stack with real data to Python until then.

## Running it

Under Docker Compose only, on the same ports as Java (API 8080, management
8081, which compose never publishes). To switch `posts` to Python:

1. Run `./scripts/db-backup.sh`.
2. Add `COMPOSE_FILE=docker-compose.yml:docker-compose.posts-python.yml` to
   `.env`.
3. Run `./scripts/docker-reload.sh backend`. `posts-migrate` (the Flyway
   CLI, using Java's migrations) runs first, then `posts`.

To switch back, delete the line and reload. The Java image is kept under
its own name, so no Maven rebuild is needed. Kubernetes always runs Java.

The app reads the same variables compose gives Java:
`SPRING_DATASOURCE_URL` (`jdbc:postgresql://host:port/db`, no query
parameters), `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`,
`APP_CORS_ALLOWED_ORIGINS` and `SPRING_PROFILES_ACTIVE`. The defaults match
Java's `application.yml`, including its local-dev password.

Unit and integration tests: `pip install -r requirements-dev.txt`, then
`python -m pytest -m "not contract"` (integration tests need Docker).

## Contract test suite

`tests/contract/` is a black-box HTTP suite for the posts API. It starts
a throwaway Postgres, runs the Java project's Flyway migrations with the
Flyway CLI, starts a backend image, and checks routes, status codes, JSON
shapes, errors, paging, domain scoping and CORS. It never touches the
Compose stack or `.env`. Docker must be running.

```bash
./scripts/posts-contract-test.sh java                  # build the Java image and run the suite
./scripts/posts-contract-test.sh java -k test_posts    # extra args go to pytest
./scripts/posts-contract-test.sh python                # build the Python image and run the suite
./scripts/posts-contract-test.sh python -m "lookups or resources"   # only the tests for routes Python has so far
```

The script builds `posts-contract-<backend>:local`, creates `.venv` from
`requirements-dev.txt` when needed, then runs `pytest -m contract`. A `-m` you pass replaces that. The
first Java image build takes a few minutes.

### Re-recording shape fixtures

`tests/contract/fixtures/*.json` hold the JSON shapes (keys and types,
not values) of the Java responses. After an intended Java API change,
re-record them from Java only:

```bash
CONTRACT_RECORD=1 ./scripts/posts-contract-test.sh java -k test_shapes
```

Record mode with the Python backend fails on purpose. Review the fixture
diff before committing it.

Java behavior that looks wrong, and that the suite pins as it is, is
listed in [java-api-issues.md](../../docs/specs/backend-posts-python/java-api-issues.md).
