"use client";

import { useState } from "react";
import { Coins, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { TokenInfo, TreasuryAsset, TreasuryBudget, TreasuryView } from "@/lib/contract/gateway";
import { isStellarAddress } from "@/lib/stellar/address";
import { getBackend } from "@/lib/treasury/backend";
import { per, tokenDetails, tokenSymbol } from "@/lib/treasury/describe";
import { setAddressLabel, setDepartmentLabel } from "@/lib/treasury/labels";
import { ChangeDialog, type ChangeProps } from "./change-dialog";
import { AddressField, AmountField, CheckField, DurationField, TextField } from "./fields";
import {
  type PolicyText,
  amountText,
  durationText,
  parseCount,
  parseDuration,
  parsePeriod,
  parsePolicy,
  parsePositive,
  periodKey,
  policyText,
} from "./values";

const edit = (label: string) => (
  <Button variant="ghost" size="icon-sm" aria-label={label}>
    <Pencil />
  </Button>
);
const remove = (label: string) => (
  <Button variant="ghost" size="icon-sm" aria-label={label}>
    <Trash2 />
  </Button>
);

/* ---- payments in one token ---- */

function PolicyFields({
  policy,
  symbol,
  onChange,
}: {
  policy: PolicyText;
  symbol: string;
  onChange: (policy: PolicyText) => void;
}) {
  const setLevel = (i: number, change: Partial<PolicyText["levels"][number]>) =>
    onChange({ ...policy, levels: policy.levels.map((l, j) => (j === i ? { ...l, ...change } : l)) });
  return (
    <>
      <AmountField
        label="Largest payment allowed"
        symbol={symbol}
        value={policy.max}
        onChange={(max) => onChange({ ...policy, max })}
      />
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">Approvals needed</legend>
        <div className="grid grid-cols-[1fr_5rem_2rem] items-center gap-2 text-sm">
          <span>Any payment</span>
          <Input
            aria-label="Approvals for any payment"
            inputMode="numeric"
            value={policy.base}
            onChange={(e) => onChange({ ...policy, base: e.target.value })}
          />
        </div>
        {policy.levels.map((level, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_2rem] items-center gap-2">
            <AmountField
              hideLabel
              label={`Level ${i + 1}: from this amount`}
              symbol={symbol}
              value={level.from}
              onChange={(from) => setLevel(i, { from })}
            />
            <Input
              aria-label={`Level ${i + 1}: approvals`}
              inputMode="numeric"
              value={level.approvals}
              onChange={(e) => setLevel(i, { approvals: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove level ${i + 1}`}
              onClick={() => onChange({ ...policy, levels: policy.levels.filter((_, j) => j !== i) })}
            >
              <X />
            </Button>
          </div>
        ))}
        {policy.levels.length < 7 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange({ ...policy, levels: [...policy.levels, { from: "", approvals: "" }] })}
          >
            <Plus aria-hidden /> More approvals for larger payments
          </Button>
        )}
      </fieldset>
    </>
  );
}

export function ChangePaymentRules({ asset, ...props }: ChangeProps & { asset: TreasuryAsset }) {
  const { token, policy, info } = asset;
  if (!info.details) return null;
  const { symbol, decimals } = info.details;
  return (
    <ChangeDialog
      {...props}
      trigger={edit(`Change payment rules for ${symbol}`)}
      title={`Payments in ${symbol}`}
      start={{ policy: policyText(policy, decimals) }}
      build={(v) => {
        const parsed = parsePolicy(v.policy, decimals);
        return parsed && { type: "SetAssetPolicy", token, policy: parsed };
      }}
      fields={(v, set) => <PolicyFields policy={v.policy} symbol={symbol} onChange={(policy) => set({ policy })} />}
    />
  );
}

export function RemovePaymentRules({ asset, ...props }: ChangeProps & { asset: TreasuryAsset }) {
  const symbol = tokenSymbol(props.view, asset.token);
  return (
    <ChangeDialog
      {...props}
      trigger={remove(`Stop payments in ${symbol}`)}
      title={`Stop payments in ${symbol}`}
      description={`${symbol} in the treasury stays there, and can't be paid out until members allow it again.`}
      start={{}}
      build={() => ({ type: "RemoveAssetPolicy", token: asset.token })}
    />
  );
}

/** Look a token up before writing rules for it: amounts mean nothing without its decimals. */
function TokenLookup({ view, onFound }: { view: TreasuryView; onFound: (info: TokenInfo) => void }) {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const id = address.trim();
  const exists = view.assets.some((a) => a.token === id);
  const find = async () => {
    setBusy(true);
    const info = await getBackend()
      .gateway.getToken(id)
      .catch(() => undefined);
    setBusy(false);
    if (info?.details) onFound(info);
    else toast.error("Couldn't read a token at this address");
  };
  return (
    <div className="space-y-3">
      <TextField
        label="Token contract address"
        placeholder="C…"
        value={address}
        onChange={setAddress}
        hint="The address of the token itself, not of a wallet that holds it."
        error={exists ? "This treasury already has rules for this token." : undefined}
      />
      <Button
        type="button"
        variant="outline"
        onClick={find}
        disabled={busy || exists || !id.startsWith("C") || !isStellarAddress(id)}
      >
        {busy && <Loader2 className="animate-spin" aria-hidden />} Look up token
      </Button>
    </div>
  );
}

const NEW_POLICY: PolicyText = { max: "", base: "2", levels: [] };

export function AddToken(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={
        <Button variant="outline">
          <Coins aria-hidden /> Add a token
        </Button>
      }
      title="Allow payments in another token"
      description="Set its rules here. It also needs a budget, as a separate change, before anything can be paid."
      start={{ info: undefined as TokenInfo | undefined, policy: NEW_POLICY }}
      viewWith={({ info }) => (info ? { ...props.view, otherTokens: [...props.view.otherTokens, info] } : props.view)}
      build={({ info, policy }) => {
        const parsed = info?.details && parsePolicy(policy, info.details.decimals);
        return parsed && { type: "SetAssetPolicy", token: info.id, policy: parsed };
      }}
      fields={({ info, policy }, set) =>
        info?.details ? (
          <>
            <p className="text-sm">
              Token: <strong className="font-medium">{info.details.symbol}</strong>{" "}
              <span className="text-muted-foreground font-mono text-xs break-all">{info.id}</span>
              <span className="text-muted-foreground block text-xs">
                Anyone can make a token with any name, so check this address.
              </span>
            </p>
            <PolicyFields policy={policy} symbol={info.details.symbol} onChange={(p) => set({ policy: p })} />
          </>
        ) : (
          <TokenLookup view={props.view} onFound={(found) => set({ info: found })} />
        )
      }
    />
  );
}

export function ChangePaymentWait({ asset, ...props }: ChangeProps & { asset: TreasuryAsset }) {
  const { token, timelock, info } = asset;
  if (!info.details) return null;
  const { symbol, decimals } = info.details;
  return (
    <ChangeDialog
      {...props}
      trigger={edit(`Change the waiting period for payments in ${symbol}`)}
      title="Waiting period for large payments"
      description="After the last approval, the payment waits. A guardian can still stop it in that time."
      start={{
        on: true,
        from: timelock ? amountText(timelock.delayFrom, decimals) : "",
        delay: durationText(timelock?.delay ?? 86_400n),
      }}
      build={(v) => {
        if (!v.on) return timelock && { type: "RemovePaymentTimelock", token };
        const delayFrom = parsePositive(v.from, decimals);
        const delay = parseDuration(v.delay);
        return delayFrom === undefined || delay === undefined
          ? undefined
          : { type: "SetPaymentTimelock", token, timelock: { delayFrom, delay } };
      }}
      fields={(v, set) => (
        <>
          {timelock && <CheckField label="Large payments wait" checked={v.on} onChange={(on) => set({ on })} />}
          {v.on && (
            <>
              <AmountField
                label="Payments from this amount"
                symbol={symbol}
                value={v.from}
                onChange={(from) => set({ from })}
              />
              <DurationField label="Wait for" value={v.delay} onChange={(delay) => set({ delay })} />
            </>
          )}
        </>
      )}
    />
  );
}

/* ---- budgets ---- */

const PERIODS = ["CalendarMonth", "CalendarQuarter", "Fixed:604800"];

function PeriodField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const options = PERIODS.includes(value) ? PERIODS : [...PERIODS, value];
  return (
    <Field>
      <FieldLabel htmlFor="budget-period">How often it starts again</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="budget-period" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {per(parsePeriod(o)).replace(/^per/, "Every")}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export function ChangeBudget({ budget, ...props }: ChangeProps & { budget: TreasuryBudget }) {
  const { view, names } = props;
  const { department, token } = budget;
  const details = tokenDetails(view, token);
  if (!details) return null;
  return (
    <ChangeDialog
      {...props}
      trigger={edit(`Change the ${names.department(department)} budget`)}
      title={`${names.department(department)} budget`}
      start={{ limit: amountText(budget.limit, details.decimals), period: periodKey(budget.period) }}
      build={(v) => {
        const limit = parsePositive(v.limit, details.decimals);
        return limit === undefined
          ? undefined
          : { type: "SetBudget", department, token, budget: { limit, period: parsePeriod(v.period) } };
      }}
      fields={(v, set) => (
        <>
          <AmountField label="Budget" symbol={details.symbol} value={v.limit} onChange={(limit) => set({ limit })} />
          <PeriodField value={v.period} onChange={(period) => set({ period })} />
        </>
      )}
    />
  );
}

export function RemoveBudget({ budget, ...props }: ChangeProps & { budget: TreasuryBudget }) {
  const name = props.names.department(budget.department);
  return (
    <ChangeDialog
      {...props}
      trigger={remove(`Remove the ${name} budget`)}
      title={`Remove the ${name} budget`}
      description="Nothing can be paid from it any more, including payments that are already proposed."
      start={{}}
      build={() => ({ type: "RemoveBudget", department: budget.department, token: budget.token })}
    />
  );
}

export function AddBudget(props: ChangeProps) {
  const { view } = props;
  const next = Math.max(0, ...view.budgets.map((b) => b.department)) + 1;
  return (
    <ChangeDialog
      {...props}
      trigger={
        <Button variant="outline" size="sm">
          <Plus aria-hidden /> Add a budget
        </Button>
      }
      title="Add a budget"
      start={{ number: String(next), name: "", token: view.assets[0].token, limit: "", period: "CalendarMonth" }}
      build={(v) => {
        const decimals = tokenDetails(view, v.token)?.decimals;
        const limit = decimals === undefined ? undefined : parsePositive(v.limit, decimals);
        if (limit === undefined || !/^\d{1,9}$/.test(v.number)) return undefined;
        return {
          type: "SetBudget",
          department: Number(v.number),
          token: v.token,
          budget: { limit, period: parsePeriod(v.period) },
        };
      }}
      onProposed={({ number, name }) => name.trim() && setDepartmentLabel(view.id, Number(number), name)}
      fields={(v, set) => (
        <>
          <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
            <TextField
              label="Name"
              placeholder="e.g. Building maintenance"
              value={v.name}
              onChange={(name) => set({ name })}
              hint="Only you see this name. Other members see the number."
            />
            <TextField label="Number" value={v.number} onChange={(number) => set({ number })} />
          </div>
          {view.assets.length > 1 && (
            <Field>
              <FieldLabel htmlFor="budget-token">Token</FieldLabel>
              <Select value={v.token} onValueChange={(token) => set({ token })}>
                <SelectTrigger id="budget-token" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {view.assets.map((a) => (
                    <SelectItem key={a.token} value={a.token}>
                      {tokenSymbol(view, a.token)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <AmountField
            label="Budget"
            symbol={tokenSymbol(view, v.token)}
            value={v.limit}
            onChange={(limit) => set({ limit })}
          />
          <PeriodField value={v.period} onChange={(period) => set({ period })} />
        </>
      )}
    />
  );
}

/* ---- recipients ---- */

export function AddRecipient(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={
        <Button variant="outline" size="sm">
          <Plus aria-hidden /> Add a recipient
        </Button>
      }
      title="Allow payments to someone new"
      start={{ address: "", name: "" }}
      build={({ address }) =>
        isStellarAddress(address.trim())
          ? { type: "SetRecipientAllowed", recipient: address.trim(), allowed: true }
          : undefined
      }
      onProposed={({ address, name }) => name.trim() && setAddressLabel(address.trim(), name)}
      fields={(v, set) => (
        <>
          <AddressField
            label="Their address"
            value={v.address}
            onChange={(address) => set({ address })}
            hint="Check it with them another way, such as by phone. A payment can't be undone."
          />
          <TextField
            label="Name (optional)"
            value={v.name}
            onChange={(name) => set({ name })}
            hint="Only you see this name, in this browser."
          />
        </>
      )}
    />
  );
}

export function RemoveRecipient({ recipient, ...props }: ChangeProps & { recipient: string }) {
  const name = props.names.address(recipient);
  return (
    <ChangeDialog
      {...props}
      trigger={remove(`Stop payments to ${name}`)}
      title={`Stop payments to ${name}`}
      description="This also blocks payments to them that are already proposed."
      start={{}}
      build={() => ({ type: "SetRecipientAllowed", recipient, allowed: false })}
    />
  );
}

export function ChangeAllowlist(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={edit("Change who can be paid")}
      title="Who can be paid"
      start={{ on: props.view.config.allowlistEnabled }}
      build={({ on }) => ({ type: "SetAllowlistEnabled", enabled: on })}
      fields={(v, set) => (
        <CheckField
          label="Only approved recipients"
          hint="Safer: a wrong or fake address can't be paid. Each new recipient takes a proposal."
          checked={v.on}
          onChange={(on) => set({ on })}
        />
      )}
    />
  );
}

/* ---- how rules change ---- */

export function ChangeThreshold(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={edit("Change the approvals needed for rule changes")}
      title="Approvals for rule changes"
      start={{ count: String(props.view.config.governanceThreshold) }}
      build={({ count }) => {
        const threshold = parseCount(count);
        return threshold === undefined ? undefined : { type: "SetGovernanceThreshold", threshold };
      }}
      fields={(v, set) => <TextField label="Approvals needed" value={v.count} onChange={(count) => set({ count })} />}
    />
  );
}

export function ChangeRuleWait(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={edit("Change the waiting period for rule changes")}
      title="Waiting period for rule changes"
      description="Gives everyone time to notice a change, and a guardian time to stop it."
      start={{ delay: durationText(props.view.config.governanceDelay) }}
      build={({ delay }) => {
        const seconds = parseDuration(delay);
        return seconds === undefined ? undefined : { type: "SetGovernanceDelay", seconds };
      }}
      fields={(v, set) => (
        <DurationField label="Wait for" value={v.delay} onChange={(delay) => set({ delay })} hint="0 for none." />
      )}
    />
  );
}

export function ChangeOpenTime(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={edit("Change how long proposals can stay open")}
      title="Longest a proposal can stay open"
      start={{ time: durationText(props.view.config.maxProposalTtl) }}
      build={({ time }) => {
        const seconds = parseDuration(time);
        return seconds === undefined ? undefined : { type: "SetMaxProposalTtl", seconds };
      }}
      fields={(v, set) => <DurationField label="Up to" value={v.time} onChange={(time) => set({ time })} />}
    />
  );
}

export function ChangeIndependentExecutor(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={edit("Change who may carry out proposals")}
      title="Who carries out proposals"
      start={{ separate: props.view.independentExecutor }}
      build={({ separate }) => ({ type: "SetIndependentExecutor", enabled: separate })}
      fields={(v, set) => (
        <CheckField
          label="Someone who didn't approve must carry it out"
          hint="One more pair of eyes on every payment and rule change."
          checked={v.separate}
          onChange={(separate) => set({ separate })}
        />
      )}
    />
  );
}
