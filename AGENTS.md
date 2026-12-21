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

## Version Release Push & GitHub Pages Deployment (`推送版本號更新`)

Whenever the user asks to **「推送版本號更新」** (or otherwise requests a versioned release push), perform **both** the `main` release push **and** a live GitHub Pages website update (`https://endercup.github.io/BattleRhythm/`):

1. **Verify & build on `main`**:
   - Run `deno task check`, `deno task test`, and `deno task build` so `public/app.js` is freshly bundled and all checks pass.
   - Commit and push `main` (and push any release tag, e.g., `git push origin main --tags`, if a tag was created).
2. **Deploy `public/` to `gh-pages`**:
   - Publish only the tracked static files from `public/` (e.g., `index.html`, `style.css`, `app.js`, excluding OS metadata such as `.DS_Store`) along with an empty `.nojekyll` file at the root of the `gh-pages` branch, using isolated git plumbing (`GIT_INDEX_FILE` + `git write-tree` + `git commit-tree -p refs/heads/gh-pages` + `git update-ref refs/heads/gh-pages`) so `main`'s working tree is never switched or dirtied.
   - Push `gh-pages` to `origin` (`git push origin gh-pages`).
3. **Verify live deployment**:
   - Wait for the `pages-build-deployment` run matching the new `gh-pages` commit SHA to finish with `success` (`gh run watch <run-id> --exit-status`).
   - Confirm `https://endercup.github.io/BattleRhythm/` returns HTTP `200` and that live `index.html`, `style.css`, and `app.js` match local `public/` SHA-256 hashes.
