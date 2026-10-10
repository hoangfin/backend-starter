---
paths:
  - "**/*.{spec,test}.*"
  - "**/*-{spec,test}.*"
  - "**/{test,tests,__tests__}/**"
---

# Testing Rules

## Integrity

- Never skip, delete or loosen a failing test to make the suite pass. Fix the code, or explain why the test itself is wrong and change it on purpose.
- A flaky test is a bug. Find and fix its cause; don't add retries or quarantine it to get a green run. If you can't find the cause, report it instead of working around it.
- A bug fix comes with a test that fails without the fix.
- Watch every new test fail for the expected reason before making it pass. For a test written after the code, break the code temporarily to see it fail, then restore it. A test that has never failed may not test anything.

## What a test exercises

- Test a unit through its public API. Don't call private methods or assert on internal state, so a refactor that keeps behavior doesn't break the test.
- Use a dependency's real implementation unless it is slow, nondeterministic (clock, randomness) or crosses a process boundary (database, network, file system); replace those with a test double, except in tests of the code that talks to that boundary directly.
- Never call a real external service. Code that talks to a boundary directly (a repository, an API client) is tested against a real local instance of it (an emulator or container), or against a fake when none exists.
- Don't mock so heavily that a test type-checks but no longer exercises real behavior.
- A test that boots the whole app builds it with the same setup function the production entry point calls, rather than repeating that setup, so it runs what production runs.
- Test error paths and edge cases (empty input, boundary values, unauthorized, not found), not only the happy path.

## Structure and assertions

- Each test checks one behavior, and its name states the scenario and the expected outcome. Use the test runner's parameterized tests for table-driven cases instead of loops or conditionals inside a test.
- Every test asserts something. Assert specific values and error types, not just that a value is truthy or that something throws.
- Await every promise a test starts, assertions included. A test can finish before an unawaited promise settles, and then pass whatever that promise does.
- Wait for a condition with a timeout, never a fixed sleep. Under fake timers, advance the clock instead of waiting.

## Test doubles

- Provide a test double through the same dependency-injection mechanism production code uses, not by patching imports or globals. If a dependency can't be injected, make it injectable (wrap it, or inject a factory) rather than patching it. The one exception is the test runner's fake timers.
- Type a test double against the real dependency's interface, so it stops compiling when that interface changes.
- Check calls to a test double only when the call is the behavior (an email was sent, an event was published). Otherwise assert on the outcome.

## Isolation

- A test's result doesn't depend on run order, the current time or random values.
- Each test creates the data it needs, unique enough to run in parallel with tests that share the same resource.
- Release everything a test opens (apps, servers, connections, timers, spies, temporary files) and restore global state it changed (environment variables, fake timers) in teardown or a `finally` block, so a failed assertion doesn't leak into other tests.

## Types and test data

- Test code follows the same type-safety rules as production code unless a documented reason says otherwise. Never weaken production types to make test setup easier.
- Build test data with typed factories that fill in valid defaults and take per-test overrides, so each test spells out only the fields that matter to it.
