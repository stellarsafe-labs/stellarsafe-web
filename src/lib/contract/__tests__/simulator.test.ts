import {
  type InitConfig,
  type KnownAction,
  canApprove,
  canCancel,
  checkExecution,
  isContractError,
} from "@stellarsafe/sdk";
import { describe, expect, it } from "vitest";
import { TreasurySimulator } from "../simulator";
import contractRules from "./cases/contract-rules.json";
import testnetRun from "./cases/testnet-run.json";

type Json = Record<string, unknown>;
interface Step extends Json {
  do: string;
  by?: string;
  id?: number;
  error?: string;
}

/** Fields the SDK types as `bigint`. JSON holds them as numbers or, when large, strings. */
const BIGINT_FIELDS = new Set(
  "amount limit seconds maxAmount minAmount delayFrom delay governanceDelay maxProposalTtl spent remaining window readyAt".split(
    " ",
  ),
);
function revive<T>(value: unknown, key = ""): T {
  if (Array.isArray(value)) return value.map((v) => revive(v)) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v, k)])) as T;
  }
  return (BIGINT_FIELDS.has(key) && value !== null ? BigInt(value as string) : value) as T;
}

const PEOPLE = ["alice", "bob", "carol", "dave", "erin", "guardian", "vendor", "stranger"];

/** Name of the contract error `run` fails with, "other" for any other failure, or undefined if it succeeds. */
function errorOf(run: () => unknown): string | undefined {
  try {
    run();
    return undefined;
  } catch (e) {
    return (isContractError(e) && e.contractErrorName) || "other";
  }
}

/** The SDK decides separately who may act. Its answer must match what the simulated contract does. */
function crossCheckWithSdk(sim: TreasurySimulator, time: () => bigint) {
  const { members, independentExecutor } = sim.state;
  const probe = () => new TreasurySimulator(sim.state, time);
  for (const p of sim.state.proposals) {
    const state = sim.getProposalState(p.id);
    for (const who of PEOPLE) {
      const at = `${who} on #${p.id}`;
      const approveError = errorOf(() => probe().approve(who, p.id));
      // The SDK's helper does not look at the clock, so it can't foresee this one.
      if (approveError !== "TimelockOutlivesProposal") {
        expect(approveError === undefined, `approve: ${at}`).toBe(canApprove(p, state, members, who));
      }
      expect(errorOf(() => probe().cancel(who, p.id)) === undefined, `cancel: ${at}`).toBe(canCancel(p, members, who));

      const blocker = checkExecution(p, who, { state, members, independentExecutor });
      const executeError = errorOf(() => probe().execute(who, p.id));
      // With nothing known to block it, execution can still fail on the outcome of the change or the token transfer.
      // The contract's view names the reason more approvals won't help; `execute` only reports that they are missing.
      const expected = blocker?.code === "TimelockOutlivesProposal" ? "InsufficientApprovals" : blocker?.code;
      if (blocker) expect(executeError, `execute: ${at}`).toBe(expected);
    }
  }
}

function replay(setup: Json, steps: Step[]) {
  const { time, balances, init } = setup as { time: number; balances: Json; init: Json };
  let now = BigInt(time);
  const clock = () => now;
  const sim = TreasurySimulator.deploy("treasury", revive<InitConfig>(init), clock);
  for (const [token, v] of Object.entries(balances)) sim.state.balances[token] = BigInt(v as string);

  steps.forEach((step, i) => {
    const label = `step ${i + 1}: ${JSON.stringify(step)}`;
    const by = step.by ?? "";
    const id = BigInt(step.id ?? 0);
    const calls: Record<string, () => unknown> = {
      propose: () => sim.propose(by, revive<KnownAction>(step.action), BigInt(step.ttl as number)),
      approve: () => sim.approve(by, id),
      revoke: () => sim.revokeApproval(by, id),
      execute: () => sim.execute(by, id),
      cancel: () => sim.cancel(by, id),
      pause: () => sim.pause(by),
      deposit: () => sim.deposit(by, step.token as string, BigInt(step.amount as string)),
    };
    if (step.do === "wait") now += BigInt(step.seconds as number);
    else if (step.do === "setTime") now = BigInt(step.time as number);
    else if (step.do === "expect") check(sim, step, label);
    else {
      const before = structuredClone(sim.state);
      const error = errorOf(calls[step.do]);
      if (step.error === "any") expect(error, label).toBeDefined();
      else expect(error, label).toBe(step.error);
      if (error) expect(sim.state, `${label} must change nothing`).toEqual(before);
    }
    crossCheckWithSdk(sim, clock);
  });
}

function check(sim: TreasurySimulator, step: Step, label: string) {
  const { state, budget, config, balance, timelock, independentExecutor } =
    revive<Record<string, Json | undefined>>(step);
  if (state) {
    const { id, ...want } = state;
    const got = sim.getProposalState(BigInt(id as number));
    const seen: Json = { ...got, blockedBy: got.blockedBy?.name ?? null, readyAt: got.readyAt ?? null };
    expect(seen, label).toMatchObject(want);
  }
  if (budget) {
    const { department, token, ...want } = budget;
    expect(sim.getBudget(department as number, token as string), label).toMatchObject(want);
  }
  if (config) expect(sim.state.config, label).toMatchObject(config);
  if (timelock) {
    const { token, ...want } = timelock;
    expect(sim.state.timelocks[token as string], label).toEqual(want);
  }
  if (independentExecutor !== undefined) expect(sim.state.independentExecutor, label).toBe(independentExecutor);
  for (const [token, v] of Object.entries(balance ?? {})) {
    expect(sim.state.balances[token], label).toBe(BigInt(v as string));
  }
}

for (const file of [testnetRun, contractRules]) {
  describe(file.source, () => {
    for (const c of file.cases) {
      it(`${c.name} (${c.from})`, () => replay(file.setup, c.steps as Step[]));
    }
  });
}

describe("deployment", () => {
  const init = revive<InitConfig>(contractRules.setup.init);
  const deploy = (change: Partial<InitConfig>) =>
    errorOf(() => TreasurySimulator.deploy("treasury", { ...init, ...change }, () => 0n));
  const budget = init.budgets[0];

  it.each<[string, Partial<InitConfig>, string | undefined]>([
    ["accepts the example setup", {}, undefined],
    ["needs members", { members: [] }, "InvalidMemberCount"],
    ["needs an executor", { members: [{ address: "a", roles: 3 }] }, "MissingRequiredRole"],
    ["rejects a member without roles", { members: [{ address: "a", roles: 0 }] }, "InvalidRoles"],
    ["rejects a threshold above the approvers", { governanceThreshold: 4 }, "InvalidThreshold"],
    ["rejects a delay as long as the longest lifetime", { governanceDelay: init.maxProposalTtl }, "InvalidDelay"],
    ["rejects a too short lifetime", { maxProposalTtl: 3599n }, "InvalidTtl"],
    ["rejects too many budgets", { budgets: Array.from({ length: 21 }, () => budget) }, "InitTooLarge"],
    ["rejects too many recipients", { allowlist: Array.from({ length: 21 }, (_, i) => `r${i}`) }, "InitTooLarge"],
  ])("%s", (_, change, error) => expect(deploy(change)).toBe(error));
});

describe("events", () => {
  it("are emitted in the contract's order", () => {
    const sim = TreasurySimulator.deploy(
      "treasury",
      revive<InitConfig>(contractRules.setup.init),
      () => 1_792_065_600n,
    );
    sim.deposit("vendor", "usdc", 100n);
    const id = sim.propose("alice", { type: "Payment", token: "usdc", to: "vendor", amount: 5n, department: 1 }, 60n);
    sim.approve("alice", id);
    sim.execute("dave", id);
    expect(sim.events.map((e) => e.type)).toEqual(["payment_executed", "proposal_executed"]);

    const change = sim.propose("alice", { type: "Unpause" }, 60n);
    sim.approve("alice", change);
    sim.approve("bob", change);
    expect(sim.events.map((e) => e.type)).toEqual(["proposal_approved", "proposal_ready"]);
    sim.execute("dave", change);
    expect(sim.events.map((e) => e.type)).toEqual(["config_updated", "proposal_executed"]);
  });
});
