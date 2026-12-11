# posts-python

Work in progress. This directory will hold a Python (FastAPI) version of
the `backend/posts` API, built in phases. The design, phases and decided
questions are in the
[implementation plan](../../docs/specs/backend-posts-python/implementation-plan.md).
Java stays the reference implementation. Today the directory holds only
the contract test suite.

## Contract test suite

`tests/contract/` is a black-box HTTP suite for the posts API. It starts
a throwaway Postgres, runs the Java project's Flyway migrations with the
Flyway CLI, starts a backend image, and checks routes, status codes, JSON
shapes, errors, paging, domain scoping and CORS. It never touches the
Compose stack or `.env`. Docker must be running.

```bash
./scripts/posts-contract-test.sh java                  # build the Java image and run the suite
./scripts/posts-contract-test.sh java -k test_posts    # extra args go to pytest
./scripts/posts-contract-test.sh python                # not available until the Python backend has a Dockerfile
```

The script builds `posts-contract-<backend>:local`, creates `.venv` from
`requirements-dev.txt` when needed, then runs `pytest -m contract`. The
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
