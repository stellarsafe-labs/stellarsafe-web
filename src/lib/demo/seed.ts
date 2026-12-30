import { type InitConfig, type KnownAction, ROLE_BITS } from "@stellarsafe/sdk";
import { metadataHash } from "@/lib/api/metadata";
import { TreasurySimulator } from "@/lib/contract/simulator";
import { record } from "./gateway";
import { NEWCOMER, PEOPLE, USDC, VENDORS, demoAccount, demoContract } from "./people";
import { type DemoData, type DemoTreasury, toSeconds } from "./store";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const { Proposer, Approver, Executor, Guardian } = ROLE_BITS;
const { ada, ben, chloe, dev, eve } = PEOPLE;

/** USDC with 7 decimals. */
const usd = (n: number) => BigInt(Math.round(n * 100)) * 100_000n;
const monthly = (n: number) => ({ limit: usd(n), period: { type: "CalendarMonth" } as const });

export const NEBULA = demoContract("nebula-labs");
export const ORBIT = demoContract("orbit-grants");
export const NEBULA_DEPARTMENTS = { engineering: 1, marketing: 2, operations: 3, grants: 4 };

/** Names for department numbers, which is all the contract stores. */
export const DEMO_DEPARTMENTS: Record<string, Record<number, string>> = {
  [NEBULA]: { 1: "Engineering", 2: "Marketing", 3: "Operations", 4: "Community grants" },
  [ORBIT]: { 1: "Grants" },
};

/** Repeats on every visit, so the sample data looks the same each time. */
function randomSource(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Draft {
  by: string;
  title: string;
  description?: string;
  action: KnownAction;
  ttlDays?: number;
}

/**
 * Builds a treasury's past by running every step through the simulator at the time it "happened".
 * The sample data can therefore never show something the contract would not allow.
 */
class Story {
  private readonly steps: { at: number; run: () => void }[] = [];
  private clock = 0;
  private treasury!: DemoTreasury;
  private sim!: TreasurySimulator;
  readonly random: () => number;

  constructor(seed: number) {
    this.random = randomSource(seed);
  }

  at(at: number, run: () => void) {
    this.steps.push({ at, run });
  }

  deploy(id: string, info: DemoTreasury["info"], init: InitConfig) {
    this.sim = TreasurySimulator.deploy(id, init, () => toSeconds(this.clock));
    this.treasury = { state: this.sim.state, info, texts: {}, history: [] };
    this.commit();
  }

  propose({ by, title, description = "", action, ttlDays = 14 }: Draft): bigint {
    const text = { title, description };
    const hash = metadataHash(text);
    this.treasury.texts[hash] = text;
    const id = this.sim.propose(by, action, BigInt(ttlDays * 86_400), hash);
    this.commit();
    return id;
  }

  approve(id: bigint, by: string) {
    this.sim.approve(by, id);
    this.commit();
  }

  cancel(id: bigint, by: string) {
    this.sim.cancel(by, id);
    this.commit();
  }

  deposit(from: string, amount: bigint) {
    this.sim.deposit(from, USDC, amount);
    this.commit();
  }

  /** Propose, approve and execute, `step` apart, after any waiting period. */
  complete(draft: Draft, approvers: string[], step = 3 * HOUR) {
    const id = this.propose(draft);
    for (const by of approvers) {
      this.clock += step;
      this.approve(id, by);
    }
    const { readyAt } = this.sim.getProposal(id);
    this.clock = Math.max(this.clock, Number(readyAt ?? 0n) * 1000) + step;
    this.sim.execute(ada.address, id);
    this.commit();
  }

  finish(): DemoTreasury {
    for (const { at, run } of this.steps.sort((a, b) => a.at - b.at)) {
      this.clock = at;
      run();
    }
    this.treasury.state = this.sim.state;
    this.treasury.history.sort((a, b) => b.at - a.at);
    return this.treasury;
  }

  private commit() {
    const hash = Array.from({ length: 32 }, () =>
      Math.floor(this.random() * 256)
        .toString(16)
        .padStart(2, "0"),
    ).join("");
    record(this.treasury, this.sim.events, this.clock, hash);
  }
}

const pay = (to: { address: string }, amount: number, department: number): KnownAction => ({
  type: "Payment",
  token: USDC,
  to: to.address,
  amount: usd(amount),
  department,
});

function nebula(now: number): DemoTreasury {
  const s = new Story(0x5afe);
  const { engineering, marketing, operations, grants } = NEBULA_DEPARTMENTS;
  const monthStart = (back: number) => Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() - back, 1);
  const vary = (from: number, spread: number) => from + Math.round(s.random() * spread);
  const investor = demoAccount("investor-seed-round");
  const created = monthStart(5) - 4 * DAY;

  s.at(created, () => {
    s.deploy(
      NEBULA,
      { name: "Nebula Labs Treasury", description: "Pays Nebula Labs' suppliers and contractors." },
      {
        members: [
          { address: ada.address, roles: Approver | Executor },
          { address: ben.address, roles: Approver },
          { address: chloe.address, roles: Proposer },
          { address: dev.address, roles: Proposer | Approver | Executor },
          { address: eve.address, roles: Guardian },
        ],
        governanceThreshold: 2,
        governanceDelay: 86_400n,
        maxProposalTtl: 30n * 86_400n,
        allowlistEnabled: true,
        allowlist: Object.values(VENDORS).map((v) => v.address),
        assetPolicies: [
          {
            token: USDC,
            policy: {
              maxAmount: usd(20_000),
              tiers: [
                { minAmount: 0n, approvals: 1 },
                { minAmount: usd(500), approvals: 2 },
                { minAmount: usd(5000), approvals: 3 },
              ],
            },
          },
        ],
        budgets: [
          { department: engineering, token: USDC, budget: monthly(8000) },
          { department: marketing, token: USDC, budget: monthly(3000) },
          { department: operations, token: USDC, budget: monthly(5000) },
          { department: grants, token: USDC, budget: monthly(6000) },
        ],
      },
    );
  });
  s.at(created + HOUR, () => s.deposit(investor, usd(48_000)));
  s.at(created + 2 * HOUR, () =>
    s.complete(
      {
        by: dev.address,
        title: "Wait a day before large payments",
        description: "Gives everyone a chance to stop a payment that should not go out.",
        action: { type: "SetPaymentTimelock", token: USDC, timelock: { delayFrom: usd(5000), delay: 86_400n } },
      },
      [ada.address, ben.address],
    ),
  );

  for (let back = 5; back >= 1; back--) {
    const day = (n: number, run: () => void) => s.at(monthStart(back) + n * DAY, run);
    day(2, () =>
      s.complete(
        {
          by: dev.address,
          title: "Cloud infrastructure",
          action: pay(VENDORS.cloud, vary(1100, 300), engineering),
        },
        [ada.address, ben.address],
      ),
    );
    day(5, () =>
      s.complete(
        { by: chloe.address, title: "Contractor payroll", action: pay(VENDORS.payroll, vary(3800, 600), engineering) },
        [ada.address, dev.address],
      ),
    );
    day(9, () =>
      s.complete(
        { by: chloe.address, title: "Design sprint", action: pay(VENDORS.design, vary(600, 1400), marketing) },
        [ben.address, dev.address],
      ),
    );
    day(12, () =>
      s.complete(
        { by: chloe.address, title: "Legal retainer", action: pay(VENDORS.legal, vary(250, 200), operations) },
        [ada.address],
      ),
    );
    if (back % 2 === 1) {
      day(15, () =>
        s.complete(
          { by: dev.address, title: "Hackathon prize pool", action: pay(VENDORS.events, vary(2200, 1500), grants) },
          [ada.address, ben.address],
        ),
      );
    }
    if (back === 3) {
      day(18, () => {
        const id = s.propose({
          by: chloe.address,
          title: "Conference sponsorship",
          description: "Cancelled: the event moved online.",
          action: pay(VENDORS.events, 1800, marketing),
        });
        s.approve(id, ben.address);
        s.cancel(id, chloe.address);
      });
    }
    day(20, () => s.deposit(investor, usd(back === 2 ? 15_000 : 5000)));
  }

  // This month's payments sit in the part of the month that has passed, however short that is.
  const passed = now - monthStart(0);
  const thisMonth = (share: number, draft: Draft, approvers: string[]) =>
    s.at(monthStart(0) + passed * share, () => s.complete(draft, approvers, Math.min(3 * HOUR, passed * 0.02)));
  thisMonth(0.1, { by: dev.address, title: "Cloud infrastructure", action: pay(VENDORS.cloud, 1310.4, engineering) }, [
    ada.address,
    ben.address,
  ]);
  thisMonth(0.2, { by: chloe.address, title: "Contractor payroll", action: pay(VENDORS.payroll, 3900, engineering) }, [
    ada.address,
    dev.address,
  ]);
  thisMonth(0.3, { by: chloe.address, title: "Landing page redesign", action: pay(VENDORS.design, 1850, marketing) }, [
    ben.address,
    dev.address,
  ]);
  thisMonth(
    0.4,
    { by: chloe.address, title: "Company restructuring, legal fees", action: pay(VENDORS.legal, 3940, operations) },
    [ada.address, ben.address],
  );

  // Approved, but then the marketing budget changed. That resets approvals on all pending payments in that token.
  s.at(now - 12 * DAY, () => {
    const id = s.propose({
      by: dev.address,
      title: "Contractor payout, milestone 3",
      description: "Final milestone for the search rewrite.",
      action: pay(VENDORS.payroll, 2000, engineering),
      ttlDays: 30,
    });
    s.approve(id, ada.address);
    s.approve(id, ben.address);
  });
  s.at(now - 11 * DAY, () =>
    s.complete(
      {
        by: dev.address,
        title: "Raise the marketing budget to 4,000",
        description: "For the brand refresh.",
        action: { type: "SetBudget", department: marketing, token: USDC, budget: monthly(4000) },
      },
      [ada.address, ben.address],
    ),
  );

  // Ran out of time with one approval missing.
  s.at(now - 9 * DAY, () =>
    s.approve(
      s.propose({
        by: chloe.address,
        title: "Meetup venue deposit",
        action: pay(VENDORS.events, 750, marketing),
        ttlDays: 7,
      }),
      dev.address,
    ),
  );
  // Ready to pay.
  s.at(now - 2 * DAY, () => {
    const id = s.propose({
      by: chloe.address,
      title: "Brand refresh, final milestone",
      description: "Logo, typography and illustrations. Invoice PX-2291.",
      action: pay(VENDORS.design, 900, marketing),
    });
    s.approve(id, ben.address);
    s.approve(id, dev.address);
  });
  // One approval short.
  s.at(now - DAY, () =>
    s.approve(
      s.propose({
        by: dev.address,
        title: "Extra servers for load testing",
        description: "One-off reservation.",
        action: pay(VENDORS.cloud, 1240, engineering),
      }),
      ada.address,
    ),
  );
  // Large, so it waits a day after its last approval.
  s.at(now - 10 * HOUR, () => {
    const id = s.propose({
      by: dev.address,
      title: "Winter hackathon prizes",
      description: "Prize pool for 12 teams.",
      action: pay(VENDORS.events, 5200, grants),
    });
    for (const by of [ada, ben, dev]) s.approve(id, by.address);
  });
  // More than is left in the operations budget.
  s.at(now - 6 * HOUR, () =>
    s.approve(
      s.propose({
        by: chloe.address,
        title: "Security audit deposit",
        description: "The operations budget is nearly used up this month.",
        action: pay(VENDORS.audit, 4500, operations),
      }),
      ada.address,
    ),
  );
  // A rule change that needs one more approval.
  s.at(now - 5 * HOUR, () =>
    s.approve(
      s.propose({
        by: dev.address,
        title: `Add ${NEWCOMER.label} as an approver`,
        description: "So payments don't stall when someone is away.",
        action: { type: "AddMember", member: NEWCOMER.address, roles: Approver },
      }),
      ada.address,
    ),
  );
  // Small, so one approval is enough.
  s.at(now - 2 * HOUR, () =>
    s.propose({ by: dev.address, title: "Team day catering", action: pay(VENDORS.events, 320, operations) }),
  );
  return s.finish();
}

function orbit(now: number): DemoTreasury {
  const s = new Story(0x0b17);
  const created = now - 60 * DAY;
  s.at(created, () => {
    s.deploy(
      ORBIT,
      { name: "Orbit Grants Committee", description: "Community grants, decided by a committee of three." },
      {
        members: [
          { address: ada.address, roles: Approver | Executor },
          { address: ben.address, roles: Proposer | Approver | Executor },
          { address: eve.address, roles: Proposer | Approver | Guardian },
        ],
        governanceThreshold: 2,
        governanceDelay: 2n * 86_400n,
        maxProposalTtl: 30n * 86_400n,
        allowlistEnabled: false,
        allowlist: [],
        assetPolicies: [
          {
            token: USDC,
            policy: {
              maxAmount: usd(20_000),
              tiers: [
                { minAmount: 0n, approvals: 2 },
                { minAmount: usd(10_000), approvals: 3 },
              ],
            },
          },
        ],
        budgets: [{ department: 1, token: USDC, budget: monthly(25_000) }],
      },
    );
  });
  s.at(created + HOUR, () => s.deposit(demoAccount("foundation"), usd(75_000)));
  s.at(now - 30 * DAY, () =>
    s.complete(
      {
        by: eve.address,
        title: "Grant: smart contract tooling",
        action: pay({ address: demoAccount("grantee-tools") }, 9500, 1),
      },
      [ada.address, ben.address],
    ),
  );
  s.at(now - 3 * DAY, () =>
    s.approve(
      s.propose({
        by: eve.address,
        title: "Grant: developer workshops",
        action: pay({ address: demoAccount("grantee-edu") }, 4000, 1),
      }),
      ben.address,
    ),
  );
  return s.finish();
}

export function seedDemo(now: number): DemoData {
  return { schema: 1, skippedMs: 0, treasuries: { [NEBULA]: nebula(now), [ORBIT]: orbit(now) } };
}
