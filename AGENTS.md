# BattleRhythm Workspace Rules

## Automatic Git Commit & Push

After completing any requested code, configuration, or documentation change in this repository, automatically commit and push the changes to GitHub (`origin main`) without waiting to be asked:

1. **Verify before committing**:
   - If TypeScript/code files (`src/`, `tests/`, `deno.json`, `public/`) were modified, run `deno task check` and `deno task test` and ensure they pass.
   - If browser or shared game code (`src/web/`, `src/core/`, `src/config/`, `src/songs/`) was modified, also run `deno task build` so the tracked `public/app.js` bundle stays in sync.
   - For documentation-only changes, verification checks may be skipped.
2. **Review & stage safely**:
   - Run `git status --short` and never stage or commit secrets, local archives, or ignored artifacts (`.env*`, `*.zip`, `*.osz`, `*.sqlite*`, etc.).
3. **Commit & push**:
   - Create a clear, concise Conventional Commit message (e.g., `feat: ...`, `fix: ...`, `docs: ...`, `chore: ...`).
   - Push to `origin main`. Note that `.git/hooks/post-commit` also auto-pushes after local commits; still verify with `git status -sb` (and run `git push` explicitly if still ahead) so any push failure is caught immediately.
4. **Safety guardrails**:
   - Never force-push (`git push --force`) or rewrite published history on `main` unless explicitly asked by the user.
   - Do not auto-commit/push broken or half-finished work when blocked.
   - If `git push` fails (authentication, network, or remote conflict), report the exact error clearly to the user instead of suppressing or bypassing it.
