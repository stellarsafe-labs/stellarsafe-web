import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { duration, money, per, plural, rolesText, tierLines, tokenSymbol } from "@/lib/treasury/describe";
import type { Names } from "@/lib/treasury/labels";
import { memberWarnings, soloWarnings } from "@/lib/treasury/warnings";
import { STEPS, type Setup, preview, setupNames } from "./setup";

function Section({
  title,
  rows,
  onEdit,
}: {
  title: (typeof STEPS)[number];
  rows: [label: React.ReactNode, value: string][];
  onEdit: (step: number) => void;
}) {
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle className="text-base">
          <h3>{title}</h3>
        </CardTitle>
        <CardAction>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Edit ${title.toLowerCase()}`}
            onClick={() => onEdit(STEPS.indexOf(title))}
          >
            Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="divide-y text-sm">
          {rows.map(([label, value], i) => (
            <div key={i} className="flex flex-wrap justify-between gap-x-4 py-2">
              <dt className="text-muted-foreground min-w-0">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

/** A name never replaces the address: this is the last chance to notice a wrong one. */
const person = (names: Names, address: string) => (
  <>
    {names.known(address) && <span className="text-foreground block">{names.known(address)}</span>}
    <span className="font-mono text-xs break-all">{address}</span>
  </>
);

/** Only for a setup without problems. */
export function ReviewStep({
  setup,
  names: saved,
  me,
  onEdit,
}: {
  setup: Setup;
  names: Names;
  me: string;
  onEdit: (step: number) => void;
}) {
  const view = preview(setup);
  const names = setupNames(setup, saved);
  const { config } = view;
  const noBudget = view.assets.filter((a) => !view.budgets.some((b) => b.token === a.token));
  const warnings = [
    ...(view.members.some((m) => m.address === me)
      ? []
      : ["You are not a member, so you can create this treasury but not use it."]),
    ...soloWarnings(view, names),
    ...memberWarnings(view),
    ...noBudget.map((a) => `Nothing can be paid in ${tokenSymbol(view, a.token)} until members add a budget for it.`),
    ...(config.allowlistEnabled && view.recipients.length === 0
      ? ["Nobody can be paid until members approve a first recipient."]
      : []),
  ];
  return (
    <>
      {warnings.length > 0 && (
        <div className="border-warning/40 bg-warning/10 flex items-start gap-2 rounded-lg border p-3 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">Good to know before you create it</p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <Section
        title="Members"
        onEdit={onEdit}
        rows={[
          ["Name of the treasury", setup.name.trim()],
          ...view.members.map((m): [React.ReactNode, string] => [person(names, m.address), rolesText(m.roles)]),
        ]}
      />
      <Section
        title="Payments"
        onEdit={onEdit}
        rows={view.assets.flatMap((a) => [
          ...tierLines(view, a.token, a.policy),
          ["Largest payment allowed", money(view, a.token, a.policy.maxAmount)] as [string, string],
        ])}
      />
      <Section
        title="Budgets"
        onEdit={onEdit}
        rows={
          view.budgets.length
            ? view.budgets.map((b) => [
                names.department(b.department),
                `${money(view, b.token, b.limit)} ${per(b.period)}`,
              ])
            : [["None", ""]]
        }
      />
      <Section
        title="Recipients"
        onEdit={onEdit}
        rows={[
          ["Who can be paid", config.allowlistEnabled ? "Only approved recipients" : "Any address"],
          ...view.recipients.map((r): [React.ReactNode, string] => [person(names, r), ""]),
        ]}
      />
      <Section
        title="Rule changes"
        onEdit={onEdit}
        rows={[
          ["Approvals needed", plural(config.governanceThreshold, "approval")],
          ["Waiting period", config.governanceDelay ? duration(config.governanceDelay) : "None"],
          ["Longest a proposal can stay open", duration(config.maxProposalTtl)],
        ]}
      />
      <p className="text-muted-foreground text-sm">
        A waiting period for large payments, or a rule that someone who didn&apos;t approve must carry them out, can be
        added afterwards on the Rules page.
      </p>
    </>
  );
}
