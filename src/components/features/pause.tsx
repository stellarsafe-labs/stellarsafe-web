"use client";

import Link from "next/link";
import { hasRole } from "@stellarsafe/sdk";
import { CirclePause, CirclePlay } from "lucide-react";
import { ChangeDialog } from "@/components/features/change/change-dialog";
import { useTx } from "@/components/tx/tx-provider";
import { Button } from "@/components/ui/button";
import { fmtRelative } from "@/lib/format";
import { useHistory, useMe, useProposals, useTreasury } from "@/lib/query/hooks";
import { getBackend } from "@/lib/treasury/backend";
import { plural } from "@/lib/treasury/describe";

/** For guardians, in an emergency: one signature stops all payments. */
export function PauseButton({ treasuryId }: { treasuryId: string }) {
  const run = useTx();
  const me = useMe(treasuryId);
  const { data: view } = useTreasury(treasuryId);
  if (!view || view.config.paused || !me || !hasRole(me.roles, "Guardian")) return null;
  const { governanceThreshold } = view.config;
  return (
    <Button
      variant="destructive"
      onClick={() =>
        run({
          treasuryId,
          title: "Pause all payments",
          description: "Takes effect as soon as you sign. Use it when something looks wrong.",
          summary: () => (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>No payment can go out, not even an approved one.</li>
              <li>Members can still propose, approve and veto, and anyone can deposit.</li>
              <li>
                You can&apos;t undo this alone. Resuming takes a proposal with {plural(governanceThreshold, "approval")}
                .
              </li>
              <li>Everyone can see that you did it.</li>
            </ul>
          ),
          confirmLabel: "Sign and pause",
          destructive: true,
          successMessage: "Payments paused",
          prepare: (guardian) => getBackend().gateway.pause(treasuryId, guardian),
        })
      }
    >
      <CirclePause aria-hidden /> Pause payments
    </Button>
  );
}

/** On every page while payments are paused: why nothing can be paid, and the way out. */
export function PausedBanner({ treasuryId }: { treasuryId: string }) {
  const { data: view } = useTreasury(treasuryId);
  return view?.config.paused ? <Banner treasuryId={treasuryId} /> : null;
}

function Banner({ treasuryId }: { treasuryId: string }) {
  const { items, view, names, now } = useProposals(treasuryId);
  const me = useMe(treasuryId);
  const history = useHistory(treasuryId);
  const pause = history.data?.entries.find((e) => e.event.type === "paused");
  const resume = items?.find((i) => i.status.open && i.proposal.action.type === "Unpause");
  return (
    <div
      role="status"
      className="border-warning/40 bg-warning/10 flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:px-6"
    >
      <div className="flex flex-1 items-start gap-2 text-sm">
        <CirclePause className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
        <p>
          <strong className="font-semibold">Payments are paused.</strong>{" "}
          {pause?.event.type === "paused" &&
            `${names.address(pause.event.data.by)} paused them ${fmtRelative(pause.at, now)}. `}
          No money can leave this treasury until members approve a proposal to resume. You can still propose and
          approve.
        </p>
      </div>
      {resume ? (
        <Button asChild variant="outline" size="sm">
          <Link href={`/t/${treasuryId}/proposals/${resume.id}`}>See the proposal to resume</Link>
        </Button>
      ) : (
        items &&
        view &&
        me &&
        hasRole(me.roles, "Proposer") && (
          <ChangeDialog
            view={view}
            names={names}
            trigger={
              <Button variant="outline" size="sm">
                <CirclePlay aria-hidden /> Propose to resume
              </Button>
            }
            title="Resume payments"
            description="First make sure that what caused the pause is solved."
            start={{}}
            build={() => ({ type: "Unpause" })}
          />
        )
      )}
    </div>
  );
}
