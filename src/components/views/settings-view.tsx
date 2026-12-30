"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Address } from "@/components/shared/address";
import { CopyButton } from "@/components/shared/copy-button";
import { PageHeader } from "@/components/shared/page-header";
import { QueryError } from "@/components/shared/query-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { type NewSubscription, api } from "@/lib/api/client";
import { getSession } from "@/lib/api/session";
import { config, isDemo } from "@/lib/config";
import { CONTRACT_RELEASE } from "@/lib/contract/release";
import { qk, useMe, useRefreshTreasury, useTreasury, useTreasuryId, useTreasuryInfo } from "@/lib/query/hooks";
import { network } from "@/lib/stellar/network";
import { getBackend } from "@/lib/treasury/backend";
import { tokenSymbol } from "@/lib/treasury/describe";
import type { TreasuryInfo } from "@/lib/treasury/records";
import { errorText } from "@/lib/treasury/status";
import { useWallet } from "@/lib/wallet/wallet-provider";

const infoSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters").max(60, "Keep it under 60 characters"),
  description: z.string().trim().max(280, "Keep it under 280 characters"),
});
type InfoValues = z.infer<typeof infoSchema>;

function InfoSettings({ info, editable }: { info: TreasuryInfo; editable: boolean }) {
  const id = useTreasuryId();
  const refresh = useRefreshTreasury();
  const { ensureApiSession } = useWallet();
  const form = useForm<InfoValues>({
    resolver: zodResolver(infoSchema),
    defaultValues: { name: info.name ?? "", description: info.description ?? "" },
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  const onSubmit = async (v: InfoValues) => {
    try {
      await ensureApiSession();
      await getBackend().records.saveInfo(id, { name: v.name, description: v.description || undefined });
      await refresh(id);
      form.reset(v);
      toast.success("Saved");
    } catch (e) {
      toast.error("Couldn't save", { description: errorText(e) });
    }
  };

  return (
    <Card>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="contents">
        <CardHeader>
          <CardTitle>Name</CardTitle>
          <CardDescription>
            {getBackend().records.shared
              ? "Shown to all members. It doesn't change how the treasury works."
              : "Only you see this, in this browser. It doesn't change how the treasury works."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={!!errors.name || undefined}>
              <FieldLabel htmlFor="t-name">Treasury name</FieldLabel>
              <Input id="t-name" disabled={!editable} aria-invalid={!!errors.name} {...form.register("name")} />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.description || undefined}>
              <FieldLabel htmlFor="t-desc">Description</FieldLabel>
              <Textarea
                id="t-desc"
                rows={3}
                disabled={!editable}
                aria-invalid={!!errors.description}
                {...form.register("description")}
              />
              <FieldError errors={[errors.description]} />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-between gap-4 border-t">
          <p className="text-muted-foreground text-xs">{!editable && "Only members can change this."}</p>
          <Button type="submit" disabled={!editable || !isDirty || isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" aria-hidden />} Save
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

/** What a member can be told about, and the API's names for it. */
const TOPICS = {
  approve: { label: "A proposal is waiting for approval", types: ["proposal.created"] },
  ready: { label: "A proposal has its approvals", types: ["proposal.ready", "proposal.vetoable"] },
  paid: { label: "A payment went out", types: ["payment.executed"] },
  rules: {
    label: "Members or rules changed",
    types: ["member.added", "member.updated", "member.removed", "policy.updated", "config.updated"],
  },
  paused: { label: "Payments were paused", types: ["treasury.paused"] },
};
type Topic = keyof typeof TOPICS;
const TOPIC_KEYS = Object.keys(TOPICS) as Topic[];

function NotificationSettings({ address }: { address: string }) {
  const treasuryId = useTreasuryId();
  const queryClient = useQueryClient();
  const { ensureApiSession } = useWallet();
  const [signedIn, setSignedIn] = useState(() => getSession(address) !== null);
  const key = [...qk.account, address, "subscriptions"];
  const list = useQuery({ queryKey: key, queryFn: api.listSubscriptions, enabled: signedIn });
  const [target, setTarget] = useState("");
  const [topics, setTopics] = useState<Topic[]>(["approve", "ready", "paid", "rules", "paused"]);
  const [secret, setSecret] = useState<string>();

  const change = useMutation({
    mutationFn: async (run: () => Promise<unknown>) => {
      await ensureApiSession();
      return run();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
    onError: (e) => toast.error("Couldn't save", { description: errorText(e) }),
  });

  const webhook = target.startsWith("https://");
  const valid = webhook ? z.url().safeParse(target).success : z.email().safeParse(target).success;
  const add = () =>
    change.mutate(async () => {
      const body: NewSubscription = {
        ...(webhook ? { channel: "webhook", url: target } : { channel: "email", email: target }),
        treasuryId,
        eventTypes: topics.flatMap((t) => TOPICS[t].types),
      };
      const created = await api.createSubscription(body);
      setSecret(created.secret);
      setTarget("");
      toast.success(webhook ? "Webhook added" : "Check your inbox to confirm the address");
    });

  const mine = list.data?.filter((s) => s.treasuryId === treasuryId || s.treasuryId === null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>For you only. Other members don&apos;t see these.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!signedIn ? (
          <Button
            variant="outline"
            onClick={() =>
              ensureApiSession().then(
                () => setSignedIn(true),
                (e: unknown) => toast.error("Couldn't sign in", { description: errorText(e) }),
              )
            }
          >
            Sign in with your wallet
          </Button>
        ) : (
          <>
            {list.error && <QueryError error={list.error} retry={() => list.refetch()} />}
            {mine && mine.length > 0 && (
              <ul className="divide-y rounded-lg border text-sm">
                {mine.map((s) => {
                  const name = s.email ?? s.url ?? s.channel;
                  return (
                    <li key={s.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{name}</span>
                        <span className="text-muted-foreground text-xs">
                          {s.disabledReason ?? (s.verified ? "Active" : "Waiting for you to confirm the address")}
                        </span>
                      </span>
                      <Switch
                        checked={s.enabled}
                        aria-label={`Send notifications to ${name}`}
                        onCheckedChange={(enabled) => change.mutate(() => api.updateSubscription(s.id, { enabled }))}
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${name}`}
                        onClick={() => change.mutate(() => api.deleteSubscription(s.id))}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            {secret && (
              <div className="border-warning/40 bg-warning/5 space-y-2 rounded-lg border p-3 text-sm">
                <p>Copy this webhook secret now. It is only shown once, and proves messages come from us.</p>
                <p className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 text-xs break-all">{secret}</code>
                  <CopyButton value={secret} label="Copy the webhook secret" />
                </p>
              </div>
            )}
            <Field>
              <FieldLabel htmlFor="n-target">Send to</FieldLabel>
              <Input
                id="n-target"
                placeholder="Email address, or an https:// webhook"
                value={target}
                onChange={(e) => setTarget(e.target.value.trim())}
              />
              <FieldDescription>We only email you about this treasury.</FieldDescription>
            </Field>
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Tell me when</legend>
              {TOPIC_KEYS.map((t) => (
                <label key={t} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={topics.includes(t)}
                    onCheckedChange={(on) => setTopics(on ? [...topics, t] : topics.filter((x) => x !== t))}
                  />
                  {TOPICS[t].label}
                </label>
              ))}
            </fieldset>
            <Button onClick={add} disabled={!valid || topics.length === 0 || change.isPending}>
              {change.isPending && <Loader2 className="animate-spin" aria-hidden />} Add
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function NoNotifications({ children }: { children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
    </Card>
  );
}

export function SettingsView() {
  const id = useTreasuryId();
  const { address } = useWallet();
  const me = useMe(id);
  const info = useTreasuryInfo(id);
  const { data: view } = useTreasury(id);

  return (
    <>
      <PageHeader title="Settings" description="Its name, your notifications, and technical details." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {info.data ? (
            <InfoSettings key={JSON.stringify(info.data)} info={info.data} editable={!!me} />
          ) : (
            <Skeleton className="h-64" />
          )}
          {isDemo ? (
            <NoNotifications>The demo doesn&apos;t send notifications.</NoNotifications>
          ) : !config.apiUrl ? (
            <NoNotifications>Not available: this site runs without a StellarSafe API server.</NoNotifications>
          ) : !address || !me ? (
            <NoNotifications>Connect a member&apos;s wallet to manage your notifications.</NoNotifications>
          ) : (
            <NotificationSettings key={address} address={address} />
          )}
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Technical details</CardTitle>
          </CardHeader>
          <CardContent>
            {!view ? (
              <Skeleton className="h-48" />
            ) : (
              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="text-muted-foreground mb-1">Treasury address</dt>
                  <dd>
                    <Address address={id} chars={6} />
                  </dd>
                </div>
                {view.assets.map((a) => (
                  <div key={a.token}>
                    <dt className="text-muted-foreground mb-1">{tokenSymbol(view, a.token)} token contract</dt>
                    <dd>
                      <Address address={a.token} chars={6} />
                    </dd>
                  </div>
                ))}
                <div>
                  <dt className="text-muted-foreground">Network</dt>
                  <dd className="font-medium">{isDemo ? "Demo, in your browser" : network.label}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Contract version this app is made for</dt>
                  <dd className="font-medium">{CONTRACT_RELEASE.tag}, not audited</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Proposals so far</dt>
                  <dd className="tabular font-medium">{view.proposalCount.toString()}</dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
