## What & why

<!-- What does this change and why? Link the issue: Closes #123 -->

## How it was tested

<!-- Commands you ran and what they printed. Say so if something was not tested. -->

## Screenshots

<!-- For UI changes: desktop and 375 px wide, light and dark. Remove otherwise. -->

## Checklist

- [ ] `npm run check` passes
- [ ] `npm run test:e2e` passes (for UI changes)
- [ ] Every behaviour change has a test that fails without it
- [ ] Anything that affects money is read from the chain, not the API
- [ ] New on-chain writes go through `useTx()`
- [ ] New screens are in the accessibility scan
- [ ] `CHANGELOG.md` and docs updated, if users will notice the change
