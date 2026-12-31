import { z } from "zod";
import { tryParseAmount } from "@/lib/domain/amount";
import { isStellarAddress } from "@/lib/stellar/address";

/** The amount depends on the token's decimals, so the schema does too. */
export const paymentSchema = (decimals: number) =>
  z.object({
    title: z.string().trim().min(3, "Give the payment a short title").max(80, "Keep the title under 80 characters"),
    description: z.string().trim().max(2000, "Keep the description under 2,000 characters"),
    token: z.string().min(1, "Choose a token"),
    recipient: z.string().trim().refine(isStellarAddress, "Enter a valid Stellar address (starts with G or C)"),
    amount: z
      .string()
      .trim()
      .refine(
        (v) => (tryParseAmount(v, decimals) ?? 0n) > 0n,
        `Enter an amount greater than 0 (up to ${decimals} decimals)`,
      ),
    department: z.string().regex(/^\d{1,10}$/, "Choose the budget this payment comes from"),
    /** How long members have to approve and pay it. */
    days: z.string(),
  });

export type PaymentValues = z.infer<ReturnType<typeof paymentSchema>>;

/** Choices for how long a proposal stays open, limited by the contract's rules. */
export function openDays(maxSeconds: bigint, waitSeconds = 0n): number[] {
  const max = Number(maxSeconds) / 86_400;
  const min = Number(waitSeconds) / 86_400;
  const choices = [1, 3, 7, 14, 30].filter((d) => d <= max && d > min);
  return choices.length ? choices : [max];
}
