# General Rules

## Follow existing conventions

- Before introducing a new pattern, read nearby code and search for existing implementations, then follow what the project already does. Change a convention only for a concrete reason.
- Don't mix unrelated refactors or style migrations into a change. Consistency matters more than personal preference.
- Where existing code contradicts a rule, follow the rule and point out the conflict instead of copying the code.

## Dependencies

- Before adding a dependency, check whether an existing dependency or a platform API already covers it, and weigh its runtime or bundle cost, maintenance, compatibility, and security. Don't add a library for trivial functionality.

## Generated code

- Never hand-edit generated files, such as OpenAPI clients, ORM or GraphQL output, or other codegen. Change the source schema or generator configuration, then rerun the project's generation command.
- A file a generator creates once and then hands over, such as a database migration, is owned code: review and edit it before it's applied, never after.

## Formatting

- Follow the applicable layout rules when generating or editing code, preserving intentional line breaks.
- Don't automatically run a formatter after generating or editing code, including generated migrations and skill workflows. Run formatting commands only when the user explicitly requests formatting.
- Read-only formatting checks may be used for validation. If the formatter conflicts with an applicable layout rule, report the conflict instead of rewriting the code to satisfy it.
- Put a blank line before and after any statement that spans multiple lines, such as a wrapped import or a multi-line array or object, except at the start or end of a block.

## Comments

- Default to no comment. Add one only when a reader would otherwise misread the line it sits on: a workaround, an external constraint, a local invariant, or a subtle correctness or performance concern. Keep it to a line or two about that code.
- Don't use comments to explain design: no architecture or module-dependency explanations, no security threat walkthroughs, and no descriptions of what other modules or not-yet-written code do. That reasoning belongs in docs, commit messages, or PR descriptions.
- Don't restate the code, and don't delete useful existing comments to save lines.

## Environment variables

- Add every new environment variable to the project's example env file in the same change if it keeps one.

## Before finishing

- Run the type checker if the project has one, the relevant tests, and the linter through the project's own scripts, narrowest checks first. If a check can't be run, say so instead of assuming it passes.
- Review the change against the rules for the files it touches, and for unnecessary complexity and unrelated refactoring.
