"use client";

import { useId } from "react";
import { ROLE_BITS, type RoleName, hasRole } from "@stellarsafe/sdk";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isStellarAddress } from "@/lib/stellar/address";
import { ROLE_TEXT } from "@/lib/treasury/describe";
import { type DurationText, UNITS, type Unit } from "./values";

interface TextProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  placeholder?: string;
}

export function TextField({ label, value, onChange, hint, error, placeholder }: TextProps) {
  const id = useId();
  return (
    <Field data-invalid={!!error || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        aria-invalid={!!error}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? <FieldError>{error}</FieldError> : hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  );
}

export function AddressField(props: Omit<TextProps, "error" | "placeholder">) {
  const { value } = props;
  const bad = value !== "" && !isStellarAddress(value.trim());
  return (
    <TextField
      {...props}
      placeholder="G… or C…"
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
