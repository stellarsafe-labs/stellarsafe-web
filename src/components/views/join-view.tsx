"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CircleCheck, Loader2, Search, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PageHeader } from "@/components/shared/page-header";
import { RoleBadges } from "@/components/shared/role-badges";
import { CopyButton } from "@/components/shared/copy-button";
import { isContractAddress } from "@/lib/stellar/address";
import { config, isDemo } from "@/lib/config";
import { SHARED_TESTNET_TREASURY } from "@/lib/contract/release";
import type { TreasuryView } from "@/lib/contract/gateway";
import { ORBIT } from "@/lib/demo/seed";
import { getBackend } from "@/lib/treasury/backend";
import { money, plural } from "@/lib/treasury/describe";
import type { TreasuryInfo } from "@/lib/treasury/records";
import { errorText } from "@/lib/treasury/status";
import { useWallet } from "@/lib/wallet/wallet-provider";

const example = isDemo
  ? { id: ORBIT, name: "Orbit Grants Committee" }
  : config.network === "testnet"
    ? { id: SHARED_TESTNET_TREASURY, name: "the project's testnet treasury" }
    : undefined;

export function JoinView() {
  const { address, setConnectDialogOpen } = useWallet();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ view: TreasuryView; info?: TreasuryInfo } | null>(null);

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = input.trim();
    setFound(null);
    if (!isContractAddress(id)) {
      setError("Enter a contract address. Treasury addresses start with C and are 56 characters long.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const { gateway, records } = getBackend();
      const view = await gateway.getTreasury(id);
      setFound({ view, info: await records.getInfo(id).catch(() => undefined) });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  const member = found?.view.members.find((m) => m.address === address);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Open a treasury"
        description="Look up a treasury by its address, and see whether you are a member."
      />
      <Card>
        <CardContent>
          <form onSubmit={lookup} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
            <Field data-invalid={!!error || undefined} className="flex-1">
              <FieldLabel htmlFor="contract-id">Treasury contract address</FieldLabel>
              <Input
                id="contract-id"
                placeholder="C…"
                className="font-mono"
                spellCheck={false}
                autoComplete="off"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-invalid={!!error}
              />
              {error ? (
                <FieldError>{error}</FieldError>
              ) : (
                example && (
                  <FieldDescription>
                    Just looking?{" "}
                    <button type="button" className="underline" onClick={() => setInput(example.id)}>
                      Use the address of {example.name}
                    </button>
                  </FieldDescription>
                )
              )}
            </Field>
            <Button type="submit" className="sm:mt-6" disabled={loading}>
              {loading ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />} Look up
            </Button>
          </form>
        </CardContent>
      </Card>

      {found && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>{found.info?.name ?? "Unnamed treasury"}</CardTitle>
            <CardDescription>
              {plural(found.view.members.length, "member")}
              {found.view.assets.map((a) =>
                a.balance === undefined ? "" : ` · ${money(found.view, a.token, a.balance)}`,
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!address ? (
              <Alert>
                <AlertTitle>Connect your wallet to check membership</AlertTitle>
                <AlertDescription className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setConnectDialogOpen(true)}>
                    Connect wallet
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/t/${found.view.id}`}>View read-only</Link>
                  </Button>
                </AlertDescription>
              </Alert>
            ) : member ? (
              <Alert>
                <CircleCheck className="text-success" aria-hidden />
                <AlertTitle>You&apos;re a member</AlertTitle>
                <AlertDescription className="space-y-3">
                  <RoleBadges roles={member.roles} />
                  <Button asChild size="sm" className="w-fit">
                    <Link href={`/t/${found.view.id}`}>
                      Open treasury <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                </AlertDescription>
              </Alert>
            ) : (
              <Alert>
                <UserX aria-hidden />
                <AlertTitle>Your wallet isn&apos;t a member yet</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>
                    Send your address to a member who can propose changes. Once the members approve adding you, this
                    treasury shows up in your list.
                  </p>
                  <div className="bg-muted/40 flex items-center gap-2 rounded-md border px-2 py-1">
                    <code className="min-w-0 flex-1 text-xs break-all">{address}</code>
                    <CopyButton value={address} label="Copy your address" />
                  </div>
                  <Button asChild size="sm" variant="outline" className="w-fit">
                    <Link href={`/t/${found.view.id}`}>View read-only</Link>
                  </Button>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
