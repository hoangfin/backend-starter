---
name: review-agent-rules
description: Review new or modified agent rule Markdown files for correctness, clarity, consistency, and effectiveness.
---

# Review Agent Rules

Review new or modified Markdown files in `.agents/rules/`, including staged, unstaged, and untracked files.

Use Git status and diffs to identify changes. For untracked files, review the entire file.

Focus on changed content. Read surrounding sections and related rules when necessary.

Check for:

- **Correctness:** Inaccurate, outdated, or misleading instructions.
- **Clarity:** Ambiguous, vague, or unenforceable rules.
- **Consistency:** Conflicts with existing rules or project conventions.
- **Completeness:** Missing constraints, exceptions, or important edge cases.
- **Effectiveness:** Redundant, overly restrictive, or unnecessarily verbose instructions.

## Output

- Report only actionable issues, ordered by severity.
- Include file path, line number, explanation, and suggested fix.
- Avoid subjective style feedback and speculative issues.
- If no issues are found, say so briefly.
- Do not modify files.
