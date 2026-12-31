import Link from "next/link";
import { CONTRACT_RELEASE } from "@/lib/contract/release";
import { ORG_URL } from "@/lib/links";
import { CodeBlock } from "./code-block";
import * as spec from "./contract-spec";
import { SDK_READ_EXAMPLE, SDK_WRITE_EXAMPLE } from "./sdk-examples";

export interface DocPage {
  slug: string;
  title: string;
  description: string;
  body: () => React.ReactNode;
}

function GettingStarted() {
  return (
    <>
      <p>
        StellarSafe lets an organization hold money in a smart contract on Stellar and spend it only by rules the
        contract enforces. This app is one way to use it; the <Link href="/docs/sdk">SDK</Link> is another.
      </p>
      <h2 id="try">Try it in two minutes</h2>
      <ol>
        <li>
          In the demo, open <Link href="/connect">the app</Link> and start as <strong>Chloé Martin</strong>, a proposer.
        </li>
        <li>
          In <em>Nebula Labs Treasury</em>, choose <strong>New payment</strong> and propose 800 USDC to Pixelcraft
          Studio from Marketing. It needs <strong>2 approvals</strong>, because it is 500 USDC or more.
        </li>
        <li>
          Switch to <strong>Ben Lindqvist</strong> in the wallet menu, open the proposal and approve it. Then do the
          same as <strong>Ada Okafor</strong>.
        </li>
        <li>
          Ada is also an executor, so she can now choose <strong>Pay now</strong>. The budget, the balance and the
          history change.
        </li>
        <li>
          Try to change a rule, for example a budget. That is a proposal too, and it waits a day after its last
          approval. Use <em>Skip a day</em> in the demo banner.
        </li>
      </ol>
      <p>
        The demo follows the real contract&apos;s rules, but runs in your browser only. <em>Reset</em> starts it over.
      </p>
      <h2 id="roles">Roles</h2>
      <ul>
        <li>
          <strong>Proposer</strong>: suggests payments and rule changes, and can withdraw their own.
        </li>
        <li>
          <strong>Approver</strong>: agrees to proposals. Can take an approval back until the proposal is carried out.
        </li>
        <li>
          <strong>Executor</strong>: carries out a proposal once it has its approvals.
        </li>
        <li>
          <strong>Guardian</strong>: the emergency brake. Can veto a proposal and pause all payments, but can&apos;t
          spend anything.
        </li>
      </ul>
      <p>
        A member can have several roles, and nobody is in charge alone. The contract does let members approve their own
        proposals, so someone who is proposer, approver and executor can make payments alone wherever one approval is
        enough. Ask for at least two approvals where that matters.
      </p>
      <h2 id="names">Where names come from</h2>
      <p>
        The contract stores addresses and department numbers, not names. Names you give to people and departments stay
        in your browser. The treasury&apos;s name and the text of proposals are shared between members only if this site
        is connected to a StellarSafe API.
      </p>
    </>
  );
}

function Concepts() {
  return (
    <>
      <h2 id="lifecycle">From proposal to payment</h2>
      <p>
        Everything a treasury does is a <strong>proposal</strong>, stored in the contract: either one payment or one
        change to the rules.
      </p>
      <table>
        <thead>
          <tr>
            <th>Shown as</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Needs approvals</td>
            <td>Fewer approvals count than it needs.</td>
          </tr>
          <tr>
            <td>Waiting period</td>
            <td>It has its approvals. It can be carried out when the countdown ends, unless a guardian vetoes it.</td>
          </tr>
          <tr>
            <td>Ready</td>
            <td>An executor can carry it out now.</td>
          </tr>
          <tr>
            <td>Can&apos;t go ahead now</td>
            <td>
              It has its approvals, but something else stops it, such as a used-up budget, too little money, or a pause.
            </td>
          </tr>
          <tr>
            <td>Closed</td>
            <td>Done, withdrawn, vetoed, or expired because its time ran out. This is final.</td>
          </tr>
        </tbody>
      </table>

      <h2 id="valid-approvals">Which approvals count</h2>
      <p>The contract counts again every time. An approval counts only while:</p>
      <ul>
        <li>the person who gave it is still a member with the approver role, and</li>
        <li>the rules it was given under still apply.</li>
      </ul>
      <p>
        Every rule change restarts the approvals of all other open rule changes. A change to a token&apos;s payment
        rules, waiting period or budgets also restarts the approvals of open payments in that token. The app says which
        ones before you propose.
      </p>

      <h2 id="payments">What a payment must pass</h2>
      <ul>
        <li>
          <strong>Largest payment</strong>, per token. A token without rules can&apos;t be paid out at all.
        </li>
        <li>
          <strong>Approval levels</strong>, per token: larger payments can need more approvals. The highest level the
          amount reaches applies.
        </li>
        <li>
          <strong>Budget</strong>, per department and token. It starts again every UTC month, UTC quarter or fixed
          number of days. What is left is checked when the payment is carried out, not when it is proposed.
        </li>
        <li>
          <strong>Approved recipients</strong>, if that list is on.
        </li>
        <li>
          <strong>Waiting period</strong>, if the token has one: large payments wait after their last approval.
        </li>
        <li>
          <strong>Separate executor</strong>, if that rule is on: someone whose approval counts can&apos;t also carry it
          out.
        </li>
      </ul>

      <h2 id="rule-changes">Changing the rules</h2>
      <p>
        Members, budgets, recipients and all other rules change by proposal. Each needs the treasury&apos;s number of
        approvals for rule changes, and then waits out its waiting period.
      </p>
      <p>
        The contract accepts some changes as proposals and only refuses them at the end, such as removing the last
        executor. The app checks for that first and tells you.
      </p>

      <h2 id="guardians">Pause and veto</h2>
      <p>
        One guardian can pause all payments at once. Resuming takes a proposal. A guardian can also veto any open
        proposal, except one that removes another guardian or changes their roles, so a guardian who misuses the role
        can always be removed.
      </p>
    </>
  );
}

function Security() {
  return (
    <>
      <p>
        StellarSafe&apos;s guarantees come from the treasury contract. The API and this dashboard improve usability but
        are not trusted for anything that moves money.
      </p>
      <h2 id="trust">Trust boundaries</h2>
      <table>
        <thead>
          <tr>
            <th>Component</th>
            <th>Trusted for</th>
            <th>Not trusted for</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Treasury contract</td>
            <td>Holding the money, roles, rules, approvals, payments</td>
            <td>—</td>
          </tr>
          <tr>
            <td>User wallet</td>
            <td>Authorizing each action</td>
            <td>—</td>
          </tr>
          <tr>
            <td>StellarSafe API</td>
            <td>Names, descriptions, notifications, indexed history</td>
            <td>Approvals, balances, policy, permissions</td>
          </tr>
          <tr>
            <td>Web dashboard</td>
            <td>Displaying chain state, building transactions</td>
            <td>Enforcing rules (it only previews them)</td>
          </tr>
        </tbody>
      </table>

      <h2 id="web">How the dashboard upholds this</h2>
      <ul>
        <li>
          Rules, roles, approvals, budgets and balances are read from the contract and marked <em>On-chain</em> with the
          ledger they were read at. The contract can&apos;t list its budgets and approved recipients, so the app finds
          them in past events or the API, confirms each with the contract, and says when the list may be incomplete.
        </li>
        <li>
          Names and descriptions are display-only. What a proposal does is always described from the contract, with the
          full address, so a misleading title can&apos;t hide a recipient. A description that doesn&apos;t match the
          hash on chain is not shown.
        </li>
        <li>
          Every action is first tried with the contract without sending it. You see the outcome and the fee before your
          wallet asks you to sign.
        </li>
        <li>
          The confirmation dialog states exactly what will be signed. Users sign in their own wallet; the app never sees
          keys.
        </li>
        <li>
          The app refuses to start against mainnet unless <code>NEXT_PUBLIC_ALLOW_MAINNET=true</code> is set explicitly.
        </li>
        <li>Strict security headers: CSP, frame denial, no referrer leakage, no MIME sniffing.</li>
        <li>API sessions are short-lived, held in session storage, and obtained by signing a challenge.</li>
      </ul>

      <h2 id="threats">Threat model highlights</h2>
      <table>
        <thead>
          <tr>
            <th>Threat</th>
            <th>Mitigation</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Compromised API approves a payment</td>
            <td>Impossible: approvals require the approver&apos;s signature; the API holds no keys.</td>
          </tr>
          <tr>
            <td>Compromised API shows fake approval counts</td>
            <td>Counts are read from the contract, not the API.</td>
          </tr>
          <tr>
            <td>Duplicate execution</td>
            <td>The proposal closes in the same transaction as the payment.</td>
          </tr>
          <tr>
            <td>Old approvals reused after rule changes</td>
            <td>They stop counting. Approvers have to approve again.</td>
          </tr>
          <tr>
            <td>Departed employee&apos;s approvals</td>
            <td>Removed members&apos; approvals stop counting immediately.</td>
          </tr>
          <tr>
            <td>Approval used weeks later</td>
            <td>Every proposal expires, at a time its proposer chooses within the treasury&apos;s limit.</td>
          </tr>
          <tr>
            <td>Phishing recipient swap</td>
            <td>Approved recipients; the full address is shown at review and signing.</td>
          </tr>
          <tr>
            <td>One member proposes, approves and pays alone</td>
            <td>
              Possible where one approval is enough: the contract allows approving your own proposal. The app warns
              about this when a treasury is created.
            </td>
          </tr>
          <tr>
            <td>Members agree on a harmful rule change</td>
            <td>The waiting period gives others time to notice, and a guardian time to veto.</td>
          </tr>
          <tr>
            <td>Guardian misuses the role</td>
            <td>Can block payments but not spend, and can&apos;t veto their own removal.</td>
          </tr>
          <tr>
            <td>Wrong network signing</td>
            <td>Wallet network is checked; signing is blocked on mismatch.</td>
          </tr>
          <tr>
            <td>Malicious CSV formulas in exports</td>
            <td>Cells beginning with = + - @ are escaped.</td>
          </tr>
        </tbody>
      </table>

      <h2 id="status">Audit status</h2>
      <p>
        The contracts have <strong>not</strong> completed an independent security review. Use testnet only. Report
        vulnerabilities privately via the security policy in the <code>stellarsafe-contracts</code> repository.
      </p>
    </>
  );
}

function ContractInterface() {
  return (
    <>
      <p>
        This is the interface of the treasury contract in{" "}
        <a href={`${ORG_URL}/stellarsafe-contracts/tree/${CONTRACT_RELEASE.tag}`}>
          stellarsafe-contracts {CONTRACT_RELEASE.tag}
        </a>
        , the release this app deploys and talks to. The page is generated from the release&apos;s own{" "}
        <code>spec/treasury.json</code>.
      </p>
      <p>
        Wasm SHA-256, which is also the hash on chain: <code className="break-all">{CONTRACT_RELEASE.wasmHash}</code>
      </p>
      <h2 id="conventions">Conventions</h2>
      <ul>
        <li>
          Times are Unix seconds and durations are seconds, both <code>u64</code>. Amounts are <code>i128</code> in the
          token&apos;s smallest unit.
        </li>
        <li>
          Roles are a <code>u32</code> of added-up numbers: proposer 1, approver 2, executor 4, guardian 8.
        </li>
        <li>Proposal ids start at 0 and are never reused.</li>
        <li>
          The acting member is the first argument and has to authorize the call. Anyone may call <code>deposit</code>,{" "}
          <code>prune_proposals</code> and <code>migrate</code>.
        </li>
      </ul>
      <h2 id="constructor">Constructor</h2>
      <p>It runs in the deployment itself, so nobody can claim a treasury in between.</p>
      <CodeBlock filename="constructor" code={spec.constructorText} />
      <h2 id="writes">Functions that change something</h2>
      <CodeBlock filename="writes" code={spec.writesText} />
      <h2 id="reads">Functions that read</h2>
      <CodeBlock filename="reads" code={spec.readsText} />
      <h2 id="types">Types</h2>
      <CodeBlock filename="types" code={spec.typesText} />
      <h2 id="errors">Errors</h2>
      <table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Name</th>
            <th>Meaning</th>
          </tr>
        </thead>
        <tbody>
          {spec.errors.map((e) => (
            <tr key={e.code}>
              <td>{e.code}</td>
              <td className="pr-3">
                <code>{e.name}</code>
              </td>
              <td>{e.doc}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2 id="events">Events</h2>
      <p>The name is the first topic, followed by the other topics. The rest is in the event&apos;s data.</p>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Topics</th>
            <th>Data</th>
          </tr>
        </thead>
        <tbody>
          {spec.events.map((e) => (
            <tr key={e.name}>
              <td className="pr-3">
                <code>{e.name}</code>
              </td>
              <td className="pr-3">{e.topics.join(", ")}</td>
              <td>{e.data.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Sdk() {
  return (
    <>
      <p>
        <a href="https://www.npmjs.com/package/@stellarsafe/sdk">
          <code>@stellarsafe/sdk</code>
        </a>{" "}
        lets any app read a treasury&apos;s rules, prepare and sign proposals, and follow its events. This app uses it
        for everything it does with the contract.
      </p>
      <CodeBlock filename="read.ts" code={SDK_READ_EXAMPLE} />
      <p>Every write is tried first. Nothing is sent until it is signed and submitted.</p>
      <CodeBlock filename="propose.ts" code={SDK_WRITE_EXAMPLE} />
      <p>
        More examples are in the <a href={`${ORG_URL}/stellarsafe-sdk`}>SDK repository</a>.
      </p>
    </>
  );
}

function SelfHosting() {
  return (
    <>
      <p>The dashboard is a static-friendly Next.js app. All configuration is public and set at build time.</p>
      <h2 id="env">Environment variables</h2>
      <table>
        <thead>
          <tr>
            <th>Variable</th>
            <th>Default</th>
            <th>Purpose</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>NEXT_PUBLIC_DATA_SOURCE</code>
            </td>
            <td>
              <code>demo</code>
            </td>
            <td>
              <code>demo</code> (runs in the browser with the contract&apos;s rules) or <code>live</code> (the real
              contract).
            </td>
          </tr>
          <tr>
            <td>
              <code>NEXT_PUBLIC_STELLAR_NETWORK</code>
            </td>
            <td>
              <code>testnet</code>
            </td>
            <td>
              <code>testnet</code>, <code>futurenet</code> or <code>mainnet</code>.
            </td>
          </tr>
          <tr>
            <td>
              <code>NEXT_PUBLIC_SOROBAN_RPC_URL</code>
            </td>
            <td>network default</td>
            <td>Stellar RPC server for live mode.</td>
          </tr>
          <tr>
            <td>
              <code>NEXT_PUBLIC_API_URL</code>
            </td>
            <td>—</td>
            <td>
              Optional stellarsafe-api server for live mode. Adds shared names, full history, complete lists and
              notifications.
            </td>
          </tr>
          <tr>
            <td>
              <code>NEXT_PUBLIC_DEMO_URL</code>, <code>NEXT_PUBLIC_LIVE_URL</code>
            </td>
            <td>—</td>
            <td>Optional. Lets a demo site and a live site link to each other.</td>
          </tr>
          <tr>
            <td>
              <code>NEXT_PUBLIC_SITE_URL</code>
            </td>
            <td>
              <code>http://localhost:3000</code>
            </td>
            <td>Canonical URL for metadata.</td>
          </tr>
          <tr>
            <td>
              <code>NEXT_PUBLIC_ALLOW_MAINNET</code>
            </td>
            <td>
              <code>false</code>
            </td>
            <td>
              Must be <code>true</code> to run against mainnet.
            </td>
          </tr>
        </tbody>
      </table>
      <h2 id="run">Run locally</h2>
      <CodeBlock filename="terminal" code={`npm ci\ncp .env.example .env.local\nnpm run dev`} />
      <h2 id="deploy">Deploy</h2>
      <p>
        Build with <code>npm run build</code> and serve with <code>npm start</code>, or deploy to any Next.js host.
        Configuration is validated at startup and the build fails fast on invalid values.
      </p>
      <p>
        Demo and live are chosen when building. For a public site, deploy this repository twice: once with{" "}
        <code>NEXT_PUBLIC_DATA_SOURCE=demo</code> and once with <code>live</code>. Give each its own{" "}
        <code>NEXT_PUBLIC_SITE_URL</code>, and the address of the other one. No secrets are needed.
      </p>
    </>
  );
}

export const DOCS: DocPage[] = [
  { slug: "", title: "Getting started", description: "What StellarSafe is and how to try it.", body: GettingStarted },
  {
    slug: "concepts",
    title: "Proposals & rules",
    description: "How payments and rule changes are approved, and what stops them.",
    body: Concepts,
  },
  { slug: "security", title: "Security model", description: "Trust boundaries and threat model.", body: Security },
  {
    slug: "contract-interface",
    title: "Contract interface",
    description: "Every function, type, error and event of the treasury contract.",
    body: ContractInterface,
  },
  { slug: "sdk", title: "SDK", description: "Integrate StellarSafe into your own application.", body: Sdk },
  { slug: "self-hosting", title: "Self-hosting", description: "Configuration and deployment.", body: SelfHosting },
];
