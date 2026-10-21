---
name: review-agent-skills
description: Review new or modified agent skills for correctness, clarity, consistency, completeness, and effectiveness.
---

# Review Agent Skills

Review the specified agent skill, or all new and modified skills in `.agents/skills/` if no target is provided.

Use Git status and diffs to identify staged, unstaged, and untracked changes. For new files, review the entire content.

Focus on changed content, but inspect the complete skill and related files when necessary.

## Review Criteria

- **Correctness:** Inaccurate, outdated, or misleading instructions.
- **Clarity:** Ambiguous, vague, or unenforceable instructions.
- **Consistency:** Conflicts with existing skills, rules, or project conventions.
- **Completeness:** Missing steps, prerequisites, constraints, or failure handling.
- **Triggering:** Unclear, overly broad, or overly narrow descriptions that could cause incorrect skill activation.
- **Workflow:** Inefficient, redundant, or poorly ordered steps.
- **Compatibility:** Unsupported tools, commands, paths, or agent-specific features.
- **Effectiveness:** Unnecessary complexity, excessive verbosity, or instructions that may produce unreliable results.

## Output

- Report only actionable issues, ordered by severity.
- Include file path, line number, explanation, and suggested fix.
- Avoid subjective style feedback and speculative issues.
- If no issues are found, say so briefly.
- Do not modify files.
