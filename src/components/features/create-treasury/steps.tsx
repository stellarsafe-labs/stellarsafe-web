"use client";

import { useId } from "react";
import { LIMITS } from "@stellarsafe/sdk";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  AddressField,
  AmountField,
  CheckField,
  DurationField,
  PeriodField,
  PolicyFields,
  RolesField,
  TextField,
} from "../change/fields";
import { TokenPicker } from "../change/token-picker";
import { type Setup, startPolicy } from "./setup";

interface StepProps {
  setup: Setup;
  set: (change: Partial<Setup>) => void;
}

const replace = <T,>(items: T[], i: number, change: Partial<T>) =>
  items.map((item, j) => (j === i ? { ...item, ...change } : item));
const without = <T,>(items: T[], i: number) => items.filter((_, j) => j !== i);

function Item({ title, onRemove, children }: { title: string; onRemove?: () => void; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          <h3>{title}</h3>
        </CardTitle>
        {onRemove && (
          <CardAction>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${title}`} onClick={onRemove}>
              <Trash2 />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function AddButton({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" onClick={onClick}>
      <Plus aria-hidden /> {children}
    </Button>
  );
}

export function MembersStep({ setup, set, me, nameHint }: StepProps & { me: string; nameHint: string }) {
  const { members } = setup;
  const description = useId();
  return (
    <>
      <Item title="About the treasury">
        <TextField
          label="Name"
          placeholder="e.g. St Mary's Church"
          value={setup.name}
          onChange={(name) => set({ name })}
          hint={nameHint}
        />
        <Field>
          <FieldLabel htmlFor={description}>
            What is it for? <span className="text-muted-foreground font-normal">(optional)</span>
          </FieldLabel>
          <Textarea
            id={description}
            rows={2}
            maxLength={500}
            value={setup.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </Field>
      </Item>
      {members.map((m, i) => {
        const change = (c: Partial<typeof m>) => set({ members: replace(members, i, c) });
        return (
          <Item
            key={i}
            title={m.address === me ? `Member ${i + 1} (you)` : `Member ${i + 1}`}
            onRemove={members.length > 1 ? () => set({ members: without(members, i) }) : undefined}
          >
            <AddressField
              label="Wallet address"
              value={m.address}
              onChange={(address) => change({ address })}
              hint={m.address === me ? undefined : "Ask them to send it to you, and check it with them another way."}
            />
            <TextField label="Name (optional)" value={m.name} onChange={(name) => change({ name })} />
            <RolesField roles={m.roles} onChange={(roles) => change({ roles })} />
          </Item>
        );
      })}
      {members.length < LIMITS.maxMembers && (
        <AddButton onClick={() => set({ members: [...members, { address: "", name: "", roles: 0 }] })}>
          Add member
        </AddButton>
      )}
      <p className="text-muted-foreground text-sm">Only you see the members&apos; names, in this browser.</p>
    </>
  );
}

export function PaymentsStep({ setup, set }: StepProps) {
  const { tokens, budgets } = setup;
  return (
    <>
      {tokens.map(({ info, policy }, i) => {
        const symbol = info.details!.symbol;
        return (
          <Item
            key={info.id}
            title={`Payments in ${symbol}`}
            onRemove={() => set({ tokens: without(tokens, i), budgets: budgets.filter((b) => b.token !== info.id) })}
          >
            <p className="text-muted-foreground font-mono text-xs break-all">{info.id}</p>
            <PolicyFields
              policy={policy}
              symbol={symbol}
              onChange={(p) => set({ tokens: replace(tokens, i, { policy: p }) })}
            />
          </Item>
        );
      })}
      {tokens.length < LIMITS.maxAssets && (
        <Item title={tokens.length ? "Add another token" : "Which token will it pay with?"}>
          <TokenPicker
            taken={tokens.map((t) => t.info.id)}
            onFound={(info) => set({ tokens: [...tokens, { info, policy: startPolicy(setup) }] })}
          />
        </Item>
      )}
    </>
  );
}

export function BudgetsStep({ setup, set }: StepProps) {
  const { tokens, budgets } = setup;
  const id = useId();
  return (
    <>
      <p className="text-muted-foreground text-sm">
        Every payment comes out of a budget, which starts again each period. Without a budget, nothing can be paid.
      </p>
      {budgets.map((b, i) => {
        const change = (c: Partial<typeof b>) => set({ budgets: replace(budgets, i, c) });
        const symbol = tokens.find((t) => t.info.id === b.token)?.info.details?.symbol ?? "";
        return (
          <Item key={i} title={`Budget ${i + 1}`} onRemove={() => set({ budgets: without(budgets, i) })}>
            <TextField
              label="Name"
              placeholder="e.g. Building maintenance"
              value={b.name}
              onChange={(name) => change({ name })}
              hint={`Only you see this name. Other members see "Department ${i + 1}".`}
            />
            {tokens.length > 1 && (
              <Field>
                <FieldLabel htmlFor={`${id}-${i}`}>Token</FieldLabel>
                <Select value={b.token} onValueChange={(token) => change({ token })}>
                  <SelectTrigger id={`${id}-${i}`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {tokens.map((t) => (
                      <SelectItem key={t.info.id} value={t.info.id}>
                        {t.info.details!.symbol}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <AmountField label="Amount" symbol={symbol} value={b.limit} onChange={(limit) => change({ limit })} />
            <PeriodField value={b.period} onChange={(period) => change({ period })} />
          </Item>
        );
      })}
      {budgets.length < LIMITS.maxInitBudgets && (
        <AddButton
          onClick={() =>
            set({ budgets: [...budgets, { name: "", token: tokens[0].info.id, limit: "", period: "CalendarMonth" }] })
          }
        >
          Add a budget
        </AddButton>
      )}
    </>
  );
}

export function RecipientsStep({ setup, set }: StepProps) {
  const { recipients } = setup;
  return (
    <>
      <CheckField
        label="Only approved recipients"
        hint="Safer: a wrong or fake address can't be paid. Adding a recipient later takes a proposal."
        checked={setup.onlyApproved}
        onChange={(onlyApproved) => set({ onlyApproved })}
      />
      {setup.onlyApproved && (
        <>
          {recipients.map((r, i) => {
            const change = (c: Partial<typeof r>) => set({ recipients: replace(recipients, i, c) });
            return (
              <Item key={i} title={`Recipient ${i + 1}`} onRemove={() => set({ recipients: without(recipients, i) })}>
                <AddressField label="Address" value={r.address} onChange={(address) => change({ address })} />
                <TextField
                  label="Name (optional)"
                  value={r.name}
                  onChange={(name) => change({ name })}
                  hint="Only you see this name, in this browser."
                />
              </Item>
            );
          })}
          {recipients.length < LIMITS.maxInitAllowlist && (
            <AddButton onClick={() => set({ recipients: [...recipients, { address: "", name: "" }] })}>
              Add a recipient
            </AddButton>
          )}
        </>
      )}
    </>
  );
}

export function RulesStep({ setup, set }: StepProps) {
  return (
    <Item title="Changing the rules later">
      <p className="text-muted-foreground text-sm">
        Nobody can change members, budgets or rules alone. These say how members do it together.
      </p>
      <TextField
        label="Approvals needed"
        value={setup.approvals}
        onChange={(approvals) => set({ approvals })}
        hint="At least 2 means no one person can change the rules."
      />
      <DurationField
        label="Waiting period"
        value={setup.wait}
        onChange={(wait) => set({ wait })}
        hint="After the last approval. Gives everyone time to notice, and a guardian time to stop it. 0 for none."
      />
      <DurationField
        label="Longest a proposal can stay open"
        value={setup.openTime}
        onChange={(openTime) => set({ openTime })}
        hint="Also for payments. After this, a proposal that isn't finished lapses."
      />
    </Item>
  );
}
