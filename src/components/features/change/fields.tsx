"use client";

import { useId } from "react";
import { ROLE_BITS, type RoleName, hasRole } from "@stellarsafe/sdk";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isStellarAddress } from "@/lib/stellar/address";
import { ROLE_TEXT, per } from "@/lib/treasury/describe";
import { useKnownAddresses } from "@/lib/treasury/labels";
import { type DurationText, type PolicyText, UNITS, type Unit, parsePeriod } from "./values";

interface TextProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  placeholder?: string;
  /** Offered while typing. */
  suggestions?: { value: string; label: string }[];
}

export function TextField({ label, value, onChange, hint, error, placeholder, suggestions }: TextProps) {
  const id = useId();
  return (
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        aria-invalid={!!error}
        list={suggestions && `${id}-list`}
        onChange={(e) => onChange(e.target.value)}
      />
      {suggestions && (
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </datalist>
      )}
      {error ? <FieldError>{error}</FieldError> : hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  );
}

export function AddressField(props: Omit<TextProps, "error" | "placeholder" | "suggestions">) {
  const { value } = props;
  const bad = value !== "" && !isStellarAddress(value.trim());
  const known = useKnownAddresses();
  return (
    <TextField
      {...props}
      placeholder="G… or C…"
      suggestions={known}
      error={bad ? "Enter a valid Stellar address (starts with G or C)" : undefined}
    />
  );
}

export function AmountField({
  label,
  value,
  onChange,
  symbol,
  hideLabel,
}: Pick<TextProps, "label" | "value" | "onChange"> & { symbol: string; hideLabel?: boolean }) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </FieldLabel>
      <InputGroup>
        <InputGroupInput
          id={id}
          inputMode="decimal"
          placeholder="0.00"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupText>{symbol}</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
}

export function DurationField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: DurationText;
  onChange: (value: DurationText) => void;
  hint?: string;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-2">
        <Input
          id={id}
          inputMode="numeric"
          className="w-24"
          value={value.value}
          onChange={(e) => onChange({ ...value, value: e.target.value })}
        />
        <Select value={value.unit} onValueChange={(unit) => onChange({ ...value, unit: unit as Unit })}>
          <SelectTrigger className="w-32" aria-label={`${label}: unit`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.keys(UNITS).map((u) => (
              <SelectItem key={u} value={u}>
                {u}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  );
}

export function CheckField({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onCheckedChange={(on) => onChange(on === true)}
      />
      <div className="text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

export function RolesField({ roles, onChange }: { roles: number; onChange: (roles: number) => void }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-3 text-sm font-medium">What may they do?</legend>
      {(Object.keys(ROLE_BITS) as RoleName[]).map((role) => (
        <CheckField
          key={role}
          label={ROLE_TEXT[role].label}
          hint={ROLE_TEXT[role].can}
          checked={hasRole(roles, role)}
          onChange={(on) => onChange(on ? roles | ROLE_BITS[role] : roles & ~ROLE_BITS[role])}
        />
      ))}
    </fieldset>
  );
}

export function PolicyFields({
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

const PERIODS = ["CalendarMonth", "CalendarQuarter", "Fixed:604800"];

export function PeriodField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const options = PERIODS.includes(value) ? PERIODS : [...PERIODS, value];
  return (
    <Field>
      <FieldLabel htmlFor={id}>How often it starts again</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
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
