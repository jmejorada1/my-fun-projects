# Java posts API: behavior to fix later

Behavior of the Spring Boot posts API (`backend/posts`) that looks
wrong, found while building the Python backend's contract suite. The
Python backend copies each one, so the two match
([plan Q4](implementation-plan.md#q4)). Nothing here has been changed
in Java yet. Fixing an entry means changing Java, then the contract
test that pins it, then the Python backend.

**Status:** empty until [Phase 1](implementation-plan.md#phase-1-contract-test-suite-against-java)
runs. Phase 1's implementer adds an entry for each case in
[spec.md §4.4](spec.md#44-observed-java-behavior) that looks wrong.

## Entry format

One section per issue, numbered J1, J2, ...:

```markdown
### J<n>. <short title>

- **Request:** method, path, headers and body that trigger it.
- **Java does:** status and response body (or the relevant part).
- **Expected:** what a correct API would do, and why.
- **Pinned by:** the contract test that asserts the current behavior.
- **Fix:** where in the Java code the fix would go, if known.
```

## Issues

None recorded yet.
