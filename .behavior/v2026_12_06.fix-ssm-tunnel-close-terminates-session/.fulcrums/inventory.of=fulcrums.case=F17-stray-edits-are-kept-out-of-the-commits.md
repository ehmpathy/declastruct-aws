# F17 — the stray package, lockfile, patch, and grove settings edits stay out of the commits

- **fork**: the worktree shows edits to `package.json`, `pnpm-lock.yaml`, `patches/rhachet@1.55.1.patch` (deleted), and `.agent/.actors/.../settings.of.grove.json`. a reviewer asks to split them out of this branch
- **options**
  - (a) revert them in the worktree
  - (b) leave them untouched and unstaged, and commit only the paths this change owns
- **taken**: (b). the director said to leave these edits out of the commits, and they are the director's tool edits, which a revert could break. no commit of this change carries them
- **rework**: clean
- **confidence**: 95%
