# stellarsafe-web

The app for **StellarSafe**, an open-source treasury for organizations on Stellar. A smart contract holds the
money and enforces the rules: approvals, budgets, approved recipients and waiting periods. Nobody is in charge
alone, and rules change only by a proposal that members approve.

> **Testnet software.** The StellarSafe contracts have not completed an independent security review.
> The app refuses to run against mainnet unless `NEXT_PUBLIC_ALLOW_MAINNET=true` is set.
>
> **Live mode is new.** It reads the real treasury on testnet, checked every day. A payment signed with a real
> wallet has not been tried yet; see the [changelog](CHANGELOG.md).

![The overview of the demo treasury: its money, open proposals and budgets](docs/images/overview.png)

## Quick start

```bash
npm ci
cp .env.example .env.local   # defaults to demo mode, no backend needed
npm run dev                  # http://localhost:3000
```

**Demo mode** runs in your browser with the real contract's rules, and needs no wallet. Pick a person on
`/connect`, then switch between people in the wallet menu to propose, approve and pay. _Skip a day_ passes a
waiting period.

**Live mode** uses the real contract, release [`v0.1.0-rc.1`][release], on testnet with your own wallet:

```bash
NEXT_PUBLIC_DATA_SOURCE=live npm run dev
```

To look around without being a member, open the project's [shared testnet treasury][testnet] by its address:
`CDZOHWYXMD3MRVADMULV2AYZTTPEHWUGUHTB4QV7WPVQE6QEUQZ7NTG4`.

[release]: https://github.com/stellarsafe-labs/stellarsafe-contracts/releases/tag/v0.1.0-rc.1
[testnet]: https://github.com/stellarsafe-labs/stellarsafe-contracts/blob/main/docs/TESTNET.md

## Two-minute walkthrough

Start the app in demo mode and choose **Try the demo**. Amounts and people are made up; the rules are the
contract's own.

1. **Propose.** Continue as _Chloé Martin_ and open _Nebula Labs Treasury_. Choose **New payment** and pay
   _Pixelcraft Studio_ 600 USDC from the _Marketing_ budget. Before you sign, the app says that 500 USDC or more
   needs two approvals.
2. **Approve.** Chloé can't approve payments. In the wallet menu, act as _Ben Lindqvist_, open the proposal and
   approve it. It now shows 1 of 2 approvals, and still can't be paid.
3. **Approve again and pay.** Act as _Dev Raman_, approve, then choose **Pay now**. _History_ shows who did what.
4. **Wait.** Open _Winter hackathon prizes_ under _Proposals_. It has its approvals, but a waiting period is
   running. **Skip a day** ends it.
5. **Stop.** Act as _Eve Tanaka_, the guardian. Veto a proposal, or pause all payments with one signature.
   Resuming takes a proposal that members approve.

![A payment that still needs an approval, with who approved and what is missing](docs/images/proposal.png)

The same screens on the shared testnet treasury, read from the chain without a wallet:

![The shared testnet treasury in live mode](docs/images/testnet.png)

## How the four repos connect

```mermaid
flowchart LR
  you([Member with a wallet]) -->|reviews and signs| web
  web["<b>stellarsafe-web</b><br/>this app"] --> sdk["<b>stellarsafe-sdk</b><br/>TypeScript client"]
  sdk -->|reads, simulates, sends| rpc[Stellar RPC]
  rpc --> contract["<b>stellarsafe-contracts</b><br/>treasury: holds the money,<br/>enforces the rules"]
  web -.->|optional: names, descriptions,<br/>full history, notifications| api["<b>stellarsafe-api</b><br/>indexer and backend"]
  api -->|uses the SDK to read events| rpc
```

The contract is the authority. The API can't move money, and the app works without it.

- [stellarsafe-contracts](https://github.com/stellarsafe-labs/stellarsafe-contracts)
- [stellarsafe-sdk](https://github.com/stellarsafe-labs/stellarsafe-sdk)
- [stellarsafe-api](https://github.com/stellarsafe-labs/stellarsafe-api)

## Screens

| Route                               | Screen                                                             |
| ----------------------------------- | ------------------------------------------------------------------ |
| `/`, `/docs/*`                      | Landing page and documentation                                     |
| `/connect`                          | Connect Freighter or Albedo, or pick a demo person                 |
| `/treasuries`, `/new`, `/join`      | Your treasuries, create one, open one by its address               |
| `/t/:id`                            | Overview: money, open proposals, budgets, rules, recent activity   |
| `/t/:id/proposals`, `/new`, `/:pid` | Proposals; approve, carry out, withdraw or veto; propose a payment |
| `/t/:id/members`, `/policies`       | Members, rules and budgets. Every change is a proposal             |
| `/t/:id/transactions`, `/activity`  | Payments and deposits, and the full history (both export to CSV)   |
| `/t/:id/settings`                   | Name, description, notifications, contract details                 |

## Architecture

```
src/
  app/                 Next.js App Router (marketing, console, /t/[treasuryId] shell)
  components/
    views/             One component per screen
    features/          Shared feature pieces (rule changes, create wizard, budgets, …)
    tx/                Every write: try it, review, sign, submit, confirm
    ui/                shadcn/ui primitives
  lib/
    contract/          TreasuryGateway: the contract as screens see it. Live (through
                       @stellarsafe/sdk) and the simulator with the contract's rules
    demo/              Demo gateway and sample data
    treasury/          Names and history, permissions, and actions in plain words
    api/               Client for the optional stellarsafe-api
    wallet/            Wallet adapters and provider
    query/             TanStack Query hooks
```

**The contract decides.** Roles, rules, approvals, budgets and balances come only from the contract. Names,
descriptions and history are for display. Every write is first tried with the contract, so people see the outcome
and the fee before they sign.

**The demo can't drift from the contract.** `lib/contract/__tests__/cases/contract-rules.json` holds cases taken
from the contract's own tests, and the simulator has to pass them.

The contract's interface is documented at `/docs/contract-interface`, generated from the release's own spec.

## Configuration

All variables are public (`NEXT_PUBLIC_*`) and validated at startup; see `.env.example` and `/docs/self-hosting`.
Live mode works without a [stellarsafe-api](https://github.com/stellarsafe-labs/stellarsafe-api) server. With one
(`NEXT_PUBLIC_API_URL`), members share names and descriptions, see the full history, and get notifications.

## Scripts

| Command                   | What it does                                              |
| ------------------------- | --------------------------------------------------------- |
| `npm run dev`             | Dev server                                                |
| `npm run build` / `start` | Production build / server                                 |
| `npm run check`           | Typecheck + lint + unit tests                             |
| `npm test`                | Vitest unit and screen tests                              |
| `npm run test:e2e`        | Playwright: whole flows in the demo + axe WCAG 2 AA scans |
| `npm run format`          | Prettier                                                  |

CI (`.github/workflows/ci.yml`) runs all of the above on every PR.

Every day, `.github/workflows/testnet.yml` reads the shared testnet treasury with the real app. It signs and sends
nothing. To run it yourself:

```bash
STELLARSAFE_TESTNET=1 npm test -- testnet
NEXT_PUBLIC_DATA_SOURCE=live npm run build && npm run test:live
```

## Security

- Non-custodial: keys never leave the wallet; the backend cannot approve or execute.
- Strict CSP, `frame-ancestors 'none'`, no-referrer, HSTS (`next.config.ts`).
- Network mismatch between wallet and app blocks signing.
- API sessions come from a signed challenge and live in `sessionStorage` only.
- CSV exports neutralize spreadsheet formula injection.

See `/docs/security` for the trust model and threat model, and [SECURITY.md](SECURITY.md) to report issues.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](LICENSE)
