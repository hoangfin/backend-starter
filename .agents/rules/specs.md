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

Describe the feature purpose, goals, scope, and document reading order. Include a brief status summary linked to `progress.md`; do not repeat detailed execution history.

### `requirements.md` — Requirements

Define functional and nonfunctional requirements, user stories, edge cases, constraints, and measurable acceptance criteria.

Describe **what** must be built, not how.

### `design.md` — Technical Design

Define architecture, components, data models, interfaces, execution flows, error handling, and technical decisions. Keep rationale here unless a separate decision record adds distinct value; reference that record rather than duplicating it.

Describe **how** requirements will be implemented.

### `tasks.md` — Implementation Tasks

Break implementation into small, ordered, actionable tasks with checkboxes, dependencies, relevant files, and verification criteria.

Tasks should be independently verifiable wherever possible.

### `progress.md` — Implementation Progress

Summarize current implementation state, active work, blockers, important discoveries, the latest verification results, and the next actionable step. Link to relevant tasks, decisions, or detailed evidence.

Keep enough context for another agent to resume work, while avoiding conversation transcripts, routine editing chronology, and repeated requirements or design decisions. Do not turn session-specific editing instructions into lasting feature constraints.

### `test-plan.md` — Testing and Validation

Define test cases, expected outcomes, unit/integration/end-to-end testing requirements, and final verification criteria.

Tests should trace back to requirements and acceptance criteria. Keep expected outcomes here; record actual execution results in `progress.md` or, when needed, `validation.md`.

## Optional Artifacts

Additional files may be created when useful:

- `research.md` — Codebase findings, technical research, dependencies, and investigated alternatives that inform the design. Avoid restating requirements or the selected solution in full.
- `decisions.md` — Significant architectural choices that benefit from a separate record. Capture context, the decision, its status (`proposed`, `accepted`, or `superseded`), alternatives, and consequences. Keep the current solution in `design.md`; temporary work instructions are not architectural decisions.
- `validation.md` — Detailed verification evidence, milestone or final acceptance results, and outstanding issues. State the verified scope and retain a concise current summary in `progress.md`; partial evidence does not establish feature completion.
- `contracts/` — API schemas, interface definitions, data contracts, and related specifications.

Create an optional artifact only when it has a distinct purpose and reduces duplication or makes the feature easier to understand. Keep short research notes or decision rationale in an existing document when a separate file would only repeat it.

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
- Update `progress.md` with the current state, relevant findings, blockers, latest verification, and next step. Put detailed evidence in `validation.md` only when its volume or purpose warrants a separate file.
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
- Distinguish task, milestone, and whole-feature completion in status reports.
- Do not declare the feature complete while required acceptance criteria remain unverified.

### 7. After Delivery

- Once whole-feature acceptance is verified, record completion and its verification evidence. Keep `README.md`, `requirements.md`, and `design.md` aligned with the supported behavior as the feature evolves.
- Retain completed tasks and past verification as historical evidence for their recorded scope and delivery point. Do not present past test results as fresh verification or rewrite them to imply later changes were tested.
- For subsequent changes, update the affected requirements, design, and test cases; add tasks or explicitly reopen affected tasks with the reason. Refresh `progress.md` with the current work and verification state.

## Consistency Rules

### Source of Truth

- `requirements.md` defines expected behavior and constraints.
- `design.md` defines the current technical solution; separate decision records, when present, own their detailed rationale and decision history.
- `tasks.md` owns work breakdown, dependencies, verification criteria, and task completion checkboxes.
- `progress.md` owns the current implementation status, blockers, latest verification summary, and next step.
- `test-plan.md` defines verification cases and expected outcomes; actual detailed evidence may live in `validation.md`.
- `README.md` provides the feature overview and navigation, with a brief status summary referencing `progress.md`.

### Documentation Consistency

- Keep requirements, design, tasks, implementation, and tests aligned.
- Give each requirement, design detail, decision, task state, or verification result one authoritative home. Use short summaries and references elsewhere rather than independently maintained copies.
- Update specifications when implementation changes invalidate existing documentation.
- Ensure every implementation task supports a requirement or an explicitly documented technical necessity.
- Ensure acceptance criteria are verifiable.
- Record important architectural deviations and their rationale.

### Links and External Documents

- State essential feature behavior, constraints, and acceptance criteria within the feature directory. Links to existing project guides, source code, or external research may provide context, without replacing those definitions. Shared project rules remain authoritative for repository-wide conventions.
- A feature does not need a corresponding page under `docs/`. Add or link a guide when it serves a distinct usage or operational need, rather than solely to satisfy the specification layout. Keep linked paths valid.

### Task and Progress Integrity

- Do not mark tasks complete without verifying their acceptance criteria.
- Do not report unexecuted tests as passing.
- Do not claim functionality is implemented without supporting evidence.
- Record unresolved blockers and failures explicitly.
- Keep `tasks.md` and `progress.md` synchronized.
- Preserve meaningful handoff context and verification evidence across agent sessions without accumulating a transcript of each interaction.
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
