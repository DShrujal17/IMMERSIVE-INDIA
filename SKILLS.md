# Project procedures

This is a procedure index, not a claim that project scripts or automated skills already exist.

## Before a task

1. Read [AGENTS.md](AGENTS.md), [RULES.md](RULES.md), [ARCHITECTURE.md](ARCHITECTURE.md), [API_CONTRACTS.md](API_CONTRACTS.md), [TASKS.md](TASKS.md), and [DECISIONS.md](DECISIONS.md) as relevant.
2. Inspect the current branch and working tree. Check the task boundary with the other backend developer.
3. State the plan, acceptance criteria, assumptions, and dependencies. Obtain approval before writes.

## During and after a task

1. Keep edits limited to the approved task. Use placeholders in tracked configuration.
2. Build and run focused tests or manual checks appropriate to the task. Report any blocked verification.
3. Review `git status` and tracked files for references and secrets before proposing staging or commits. Git write operations require approval.
4. Update task status and decisions only with approval; then stop for review.

## Local references

The V3 Word specification and original Excel workbook under `LocalReferences/` may be read locally for technical guidance. They must remain ignored and untracked, and must never be uploaded to the repository.
