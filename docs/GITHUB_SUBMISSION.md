# GitHub submission checklist

## Before you publish
- [ ] Rotate any credential that has ever been in a `.env` you shared or uploaded (Atlas database user, Gmail App Password, `SESSION_SECRET`). Treat them as exposed.
- [ ] `git ls-files | grep -E '\.env$|\.zip$'` prints nothing; `.env` is ignored.
- [ ] `git log -p | grep -iE "mongodb\+srv://[^ ]+:[^@ ]+@"` prints nothing (check history, not just the working tree). If it does, rewrite history or create a fresh repository.
- [ ] Remove personal data from docs and screenshots (screenshots here use synthetic `.invalid` demo accounts).
- [ ] Decide on a license and add `LICENSE`.
- [ ] Complete the Code0 section of the README honestly (see `CODE0_ACTIVITY_LOG.md`).
- [ ] Add a demo video or hosted-demo link only if real.

## Recommended repository layout
Publish the contents of `classroom-notifier-main/` as the repository root (not the outer folder with backups or zips).

```
README.md  API_DOCUMENTATION.md  ARCHITECTURE.md  TESTING_REPORT.md
KNOWN_LIMITATIONS.md  CODE0_ACTIVITY_LOG.md  DEPLOYMENT.md
.env.example  .gitignore  .gitattributes  package.json
server.js  routes/  models/  auth/  middleware/  services/  scripts/  tests/
client/  docs/ (screenshots, code0 evidence)
```

## Suggested Git commands (run only when you approve)
```bash
cd classroom-notifier-main
git status                       # review every change first
git checkout -b submission-hardening
git add -A
git status                       # confirm no .env / node_modules / dist
git commit -m "Harden security, add workflow tests, documentation and screenshots"
git push -u origin submission-hardening
# review on GitHub, then merge to main and make the repository public
```
Your working tree already had many uncommitted changes before this pass; they are included in the diff above. Review with `git diff --stat` before committing.

## Email reply
Send Frigga Cloud Labs the public repository URL (and demo link, if any) within 72 hours of the email you received on Thu 17 Dec — i.e. by about **Sun 20 Dec**, which is **tomorrow**.

## Also ready
- `docs/DEMO_SCRIPT.md` – demo recording outline
- `docs/SUBMISSION_EMAIL_DRAFT.md` – reply email draft
- `docs/code0/` – place real Code0 evidence here
