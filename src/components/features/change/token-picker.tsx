"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { TokenInfo } from "@/lib/contract/gateway";
import { KNOWN_TOKENS } from "@/lib/contract/known-tokens";
import { isStellarAddress } from "@/lib/stellar/address";
import { getBackend } from "@/lib/treasury/backend";
import { TextField } from "./fields";

/** Reads a token before anyone writes rules for it: amounts mean nothing without its decimals. */
export function TokenPicker({ taken, onFound }: { taken: string[]; onFound: (info: TokenInfo) => void }) {
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const typed = address.trim();
  const exists = taken.includes(typed);
  const known = KNOWN_TOKENS.filter((t) => !taken.includes(t.id));

  const find = async (id: string) => {
    setBusy(true);
    const info = await getBackend()
      .gateway.getToken(id)
      .catch(() => undefined);
    setBusy(false);
    if (!info?.details) return void toast.error("Couldn't read a token at this address");
    setAddress("");
    onFound(info);
  };

  return (
    <div className="space-y-4">
      {known.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {known.map((t) => (
            <Button key={t.id} type="button" variant="outline" disabled={busy} onClick={() => find(t.id)}>
              <Plus aria-hidden /> {t.symbol}
            </Button>
          ))}
        </div>
      )}
      <TextField
        label={known.length > 0 ? "Or another token's contract address" : "Token contract address"}
        placeholder="C…"
        value={address}
        onChange={setAddress}
        hint="The address of the token itself, not of a wallet that holds it."
        error={exists ? "This treasury already has rules for this token." : undefined}
      />
      <Button
        type="button"
        variant="outline"
        onClick={() => find(typed)}
        disabled={busy || exists || !typed.startsWith("C") || !isStellarAddress(typed)}
      >
        {busy && <Loader2 className="animate-spin" aria-hidden />} Look up token
      </Button>
    </div>
  );
}
