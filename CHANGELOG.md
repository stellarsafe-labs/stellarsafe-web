# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/).

## [0.1.0] - unreleased

### Known issues

- Live mode does not work with the treasury in `stellarsafe-contracts` yet: it was built against a different
  contract interface. Only demo mode works, and it still simulates that older interface.

### Added

- Demo mode: a simulated treasury that runs in the browser, with personas to switch between.
- Create-treasury wizard, and joining a treasury by contract id.
- Treasury overview with balances, department budgets, open proposals and an outflow chart.
- Payment proposals with a live policy preview: propose, approve, revoke, execute and cancel.
- Member, role and spending-policy screens.
- Transaction history and activity log, both with CSV export.
- Treasury settings and notification preferences.
- Freighter and Albedo wallet support.
- Transaction dialog that reviews, simulates, signs and confirms every write.
- Per-request Content-Security-Policy nonce, and opt-in client error reporting.
- Documentation pages under `/docs`.
- Unit tests, a Playwright approval-flow test, accessibility scans and CI.
- Code of conduct, changelog, and issue and pull request templates.

### Fixed

- Member dialogs stay mounted, so their close animation plays.
