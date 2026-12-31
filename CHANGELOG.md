# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/).

## [0.1.0] - unreleased

### Known issues

- Live mode has not been tried with a wallet-signed transaction yet. Reading and simulating on testnet work.
- The contracts have not been audited. Use testnet only.

### Changed

- **Breaking:** live mode works with the real treasury contract, release `v0.1.0-rc.1`, through `@stellarsafe/sdk`.
  It replaces a contract interface that never existed: `set_policy`, an admin role, and a factory
  (`NEXT_PUBLIC_FACTORY_CONTRACT_ID` is gone).
- Members and rules change only through proposals that members approve.
- Demo mode follows the real contract's rules, checked with cases from the contract's own tests.
- Creating a treasury covers payment rules per token, budgets, recipients and how rules change later.
- Every write is tried before signing, and shows its fee.
- The API is optional in live mode.
- The contract interface page is generated from the contract's spec.

### Added

- Guardian actions: veto a proposal, and pause all payments. A banner shows on every page while paused.
- Waiting periods with a countdown, and what blocks each proposal.
- Deposits from the app.
- A public demo site and a public live site can link to each other, and anyone can look at the shared testnet treasury.
- A daily check that reads the shared testnet treasury with the real app.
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
