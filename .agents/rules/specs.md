---
paths:
  - "specs/**"
---

# Feature Specification Rules

## Directory Convention

Every substantial feature managed through spec-driven development must have a dedicated directory:

`specs/<feature-name>/`

Example: `specs/agent-loop/`

Each feature directory is the source of truth for that feature's requirements, design, implementation tasks, progress, and validation.

## Required Files and Responsibilities

### `README.md` — Feature Overview

Describe the feature purpose, goals, scope, current status, and document reading order.

### `requirements.md` — Requirements

Define functional and nonfunctional requirements, user stories, edge cases, constraints, and measurable acceptance criteria.

Describe **what** must be built, not how.

### `design.md` — Technical Design

Define architecture, components, data models, interfaces, execution flows, error handling, and technical decisions.

Describe **how** requirements will be implemented.

### `tasks.md` — Implementation Tasks

Break implementation into small, ordered, actionable tasks with checkboxes, dependencies, relevant files, and verification criteria.

Tasks should be independently verifiable wherever possible.

### `progress.md` — Implementation Progress

Record completed work, current implementation state, blockers, important discoveries, test results, and the next actionable step.

Maintain enough context for another agent to resume work without reconstructing previous decisions.

### `test-plan.md` — Testing and Validation

Define test cases, expected outcomes, unit/integration/end-to-end testing requirements, and final verification criteria.

Tests should trace back to requirements and acceptance criteria.

## Optional Artifacts

Additional files may be created when useful:

- `research.md` — Existing codebase findings, technical research, dependencies, and investigated alternatives.
- `decisions.md` — Important architectural decisions, trade-offs, and their rationale.
- `validation.md` — Final acceptance results, verification evidence, and outstanding issues.
- `contracts/` — API schemas, interface definitions, data contracts, and related specifications.

Do not create optional artifacts unless they add meaningful value.

## Agent Workflow

### 1. Before Implementation

- Read the feature's `README.md`, `requirements.md`, `design.md`, `tasks.md`, `progress.md`, and `test-plan.md`.
- Understand the feature's goals, constraints, architecture, and acceptance criteria.
- Review relevant existing implementation and dependencies.
- Identify completed work, unresolved blockers, and the next actionable task.
- Clarify contradictions or missing critical information before making irreversible changes.

### 2. Before Each Task

- Select the next appropriate incomplete task from `tasks.md`.
- Check dependencies and prerequisites.
- Identify affected files, interfaces, and components.
- Understand the task's acceptance criteria and required tests.
- Follow existing architecture and repository conventions.

### 3. During Implementation

- Follow the approved requirements and architectural design.
- Implement tasks incrementally.
- Avoid unrelated changes and unnecessary refactoring.
- Write or update appropriate tests alongside implementation.
- Preserve compatibility with existing functionality unless changes are explicitly required.
- Record important discoveries, blockers, or deviations.

### 4. After Each Task

- Verify the implementation against its acceptance criteria.
- Execute relevant tests and record their results.
- Update the task checkbox in `tasks.md` only after successful verification.
- Update `progress.md` with completed work, findings, blockers, and next steps.
- Keep related specifications synchronized with actual implementation.

### 5. When Requirements or Design Change

- Update the affected specification files before or alongside implementation.
- Reconcile dependent tasks, interfaces, and test cases.
- Document important technical decisions and trade-offs.
- Identify any previously completed work requiring revalidation.
- Do not silently introduce behavior that contradicts the specifications.

### 6. Before Declaring Completion

- Confirm that all required tasks are completed.
- Execute the applicable test plan.
- Verify all acceptance criteria.
- Review outstanding blockers, failures, and unresolved deviations.
- Ensure specifications accurately reflect the final implementation.
- Update `progress.md` with final results and completion status.
- Do not declare the feature complete while required acceptance criteria remain unverified.

## Consistency Rules

### Source of Truth

- `requirements.md` defines expected behavior and constraints.
- `design.md` defines the technical solution.
- `tasks.md` defines implementation work and its completion state.
- `progress.md` records actual implementation state and execution history.
- `test-plan.md` defines how correctness is verified.
- `README.md` provides the feature overview and navigation.

### Documentation Consistency

- Keep requirements, design, tasks, implementation, and tests aligned.
- Do not duplicate large sections across files; reference the authoritative document.
- Update specifications when implementation changes invalidate existing documentation.
- Ensure every implementation task supports a requirement or an explicitly documented technical necessity.
- Ensure acceptance criteria are verifiable.
- Record important architectural deviations and their rationale.

### Task and Progress Integrity

- Do not mark tasks complete without verifying their acceptance criteria.
- Do not report unexecuted tests as passing.
- Do not claim functionality is implemented without supporting evidence.
- Record unresolved blockers and failures explicitly.
- Keep `tasks.md` and `progress.md` synchronized.
- Preserve meaningful progress information across agent sessions.
- Distinguish completed, in-progress, blocked, and unverified work.

### Implementation Discipline

- Prefer extending existing specifications over creating redundant documents.
- Follow approved designs unless a justified change is documented.
- Avoid scope expansion without updating requirements and tasks.
- Keep changes focused on the current feature.
- Do not sacrifice correctness or required validation for task completion.
- When instructions conflict, identify the conflict rather than silently choosing an inconsistent implementation.

## Scope

These rules apply to substantial features under `specs/`.

Small bug fixes, trivial changes, and routine maintenance do not require a full feature specification unless explicitly requested.

Existing feature specifications should be maintained and extended rather than recreated unnecessarily.

The specification directory describes the feature and guides implementation; actual source code and tests remain in the repository's established implementation directories unless the project architecture specifies otherwise.