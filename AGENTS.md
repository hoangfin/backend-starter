## Project Rules and Skills

### Rule Discovery

- Before starting work, read applicable rules in `.agents/rules/` and identify relevant skills in `.agents/skills/`.
- Follow project rules and existing conventions. Pass applicable requirements to delegated agents when their contexts do not already include them.

### Skill Selection

- Prefer project skills when their responsibilities overlap with external skills.
- Use external capabilities to complement project workflows. When explicitly requested, use them while respecting applicable project requirements.
- Avoid executing competing workflows for the same responsibility.

### Conflict Resolution

- Follow explicit user instructions, subject to higher-priority system and developer instructions.
- Otherwise, project rules and skills take precedence over external workflows and agent defaults.
- If a conflict remains unresolved, explain it and request clarification.

## Feature Planning

When creating, reviewing, or modifying specifications under `specs/`, or implementing work governed by those specifications, follow `.agents/rules/specs.md`.

## Research Before Implementation

Before planning or implementing unfamiliar or complex features, examine existing project patterns and research relevant established open-source projects on GitHub when useful. Compare approaches and trade-offs, then adapt proven patterns to the project's requirements rather than blindly copying them.
