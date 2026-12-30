import { Controller, type UseFormReturn } from "react-hook-form";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import type { TreasuryView } from "@/lib/contract/gateway";
import { shortAddress } from "@/lib/stellar/address";
import { money, plural, tokenSymbol } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";
import type { PaymentValues } from "./schema";

interface Props {
  form: UseFormReturn<PaymentValues>;
  view: TreasuryView;
  names: Names;
  /** Token chosen now. */
  token: string;
  /** Choices for how many days it stays open. */
  days: number[];
  /** Whether other members will see the title and description. */
  textShared: boolean;
  formId: string;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  className?: string;
}

export function ProposalFormCard({ form, view, names, token, days, textShared, formId, onSubmit, className }: Props) {
  const budgets = view.budgets.filter((b) => b.token === token);
  // Only offer a closed list when we know it is the whole list.
  const pickRecipient = view.config.allowlistEnabled && view.listsComplete;
  return (
    <Card className={className}>
      <CardContent>
        <form onSubmit={onSubmit} noValidate id={formId}>
          <FieldGroup>
            <Controller
              name="title"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="title">Title</FieldLabel>
                  <Input
                    id="title"
                    placeholder="e.g. Roof repair, second invoice"
                    aria-invalid={fieldState.invalid}
                    {...field}
                  />
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            {view.assets.length > 1 && (
              <Controller
                name="token"
                control={form.control}
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="token">Pay in</FieldLabel>
                    <Select
                      value={field.value}
                      onValueChange={(v) => {
                        field.onChange(v);
                        // Budgets belong to one token.
                        form.resetField("department");
                      }}
                    >
                      <SelectTrigger id="token" className="w-full">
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
              />
            )}

            <Controller
              name="recipient"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="recipient">Recipient</FieldLabel>
                  {pickRecipient ? (
                    <Select
                      value={field.value}
                      onValueChange={(v) => {
                        field.onChange(v);
                        field.onBlur();
                      }}
                    >
                      <SelectTrigger id="recipient" className="w-full" aria-invalid={fieldState.invalid}>
                        <SelectValue placeholder="Choose who to pay" />
                      </SelectTrigger>
                      <SelectContent>
                        {view.recipients.map((a) => (
                          <SelectItem key={a} value={a}>
                            {names.known(a)}
                            <span className="text-muted-foreground font-mono text-xs">{shortAddress(a)}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <>
                      <Input
                        id="recipient"
                        list="known-recipients"
                        placeholder="G… or C…"
                        className="font-mono"
                        spellCheck={false}
                        autoComplete="off"
                        aria-invalid={fieldState.invalid}
                        {...field}
                      />
                      <datalist id="known-recipients">
                        {view.recipients.map((a) => (
                          <option key={a} value={a}>
                            {names.known(a)}
                          </option>
                        ))}
                      </datalist>
                    </>
                  )}
                  <FieldDescription>
                    {pickRecipient
                      ? "Only approved recipients can be paid. To add one, propose a rule change."
                      : view.config.allowlistEnabled
                        ? "This treasury only pays approved recipients. Check the whole address: a payment can't be undone."
                        : "Check the whole address. A payment on Stellar can't be undone."}
                  </FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />

            <div className="grid gap-6 sm:grid-cols-2">
              <Controller
                name="amount"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="amount">Amount</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id="amount"
                        inputMode="decimal"
                        placeholder="0.00"
                        className="tabular"
                        aria-invalid={fieldState.invalid}
                        {...field}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>{tokenSymbol(view, token)}</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                name="department"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor="department">Budget</FieldLabel>
                    {budgets.length > 0 ? (
                      <Select
                        value={field.value}
                        onValueChange={(v) => {
                          field.onChange(v);
                          field.onBlur();
                        }}
                      >
                        <SelectTrigger id="department" className="w-full" aria-invalid={fieldState.invalid}>
                          <SelectValue placeholder="Choose a budget" />
                        </SelectTrigger>
                        <SelectContent>
                          {budgets.map((b) => (
                            <SelectItem key={b.department} value={String(b.department)}>
                              {names.department(b.department)}
                              <span className="text-muted-foreground tabular text-xs">
                                {money(view, b.token, b.remaining)} left
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input id="department" inputMode="numeric" placeholder="Budget number" {...field} />
                    )}
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>

            <Controller
              name="description"
              control={form.control}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="description">
                    Description <span className="text-muted-foreground font-normal">(optional)</span>
                  </FieldLabel>
                  <Textarea
                    id="description"
                    rows={4}
                    placeholder="Invoice number, what it is for…"
                    aria-invalid={fieldState.invalid}
                    {...field}
                  />
                  <FieldDescription>
                    {textShared
                      ? "Members see this when they decide. Don't put anything secret in it."
                      : "The title and description stay in this browser, because this site has no server to share them. Members see the amount, recipient and budget, so tell them what it is for."}
                  </FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
            <Controller
              name="days"
              control={form.control}
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="days">Time to approve and pay</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="days" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {days.map((d) => (
                        <SelectItem key={d} value={String(d)}>
                          {plural(d, "day")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>After this it closes, and you would need a new proposal.</FieldDescription>
                </Field>
              )}
            />
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
