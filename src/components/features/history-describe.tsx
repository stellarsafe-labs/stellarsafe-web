import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Check,
  CirclePause,
  Eraser,
  FilePlus2,
  type LucideIcon,
  Rocket,
  Scale,
  ThumbsUp,
  Timer,
  Undo2,
  Wrench,
} from "lucide-react";
import { type Context, actionTitle, money, plural } from "@/lib/treasury/describe";
import type { HistoryEvent } from "@/lib/treasury/records";

export const HISTORY_META: Record<HistoryEvent["type"], { icon: LucideIcon; label: string; tone: string }> = {
  treasury_initialized: { icon: Rocket, label: "Treasury created", tone: "text-primary" },
  deposited: { icon: ArrowDownLeft, label: "Deposit", tone: "text-success" },
  proposal_created: { icon: FilePlus2, label: "Proposed", tone: "text-info" },
  proposal_approved: { icon: ThumbsUp, label: "Approved", tone: "text-success" },
  proposal_ready: { icon: Timer, label: "Waiting period started", tone: "text-info" },
  approval_revoked: { icon: Undo2, label: "Approval taken back", tone: "text-warning" },
  proposal_cancelled: { icon: Ban, label: "Cancelled", tone: "text-muted-foreground" },
  proposal_executed: { icon: Check, label: "Carried out", tone: "text-success" },
  payment_executed: { icon: ArrowUpRight, label: "Paid", tone: "text-success" },
  config_updated: { icon: Scale, label: "Rules changed", tone: "text-warning" },
  paused: { icon: CirclePause, label: "Payments paused", tone: "text-warning" },
  proposal_pruned: { icon: Eraser, label: "Cleared from the contract", tone: "text-muted-foreground" },
  storage_migrated: { icon: Wrench, label: "Contract storage updated", tone: "text-muted-foreground" },
};

/** Who did it, if the event says so. */
export function eventActor({ type, data }: HistoryEvent): string | undefined {
  switch (type) {
    case "proposal_created":
      return data.proposer;
    case "proposal_approved":
    case "approval_revoked":
      return data.approver;
    case "proposal_cancelled":
    case "paused":
      return data.by;
    case "proposal_executed":
      return data.executor;
    case "deposited":
      return data.from;
    default:
      return undefined;
  }
}

/** One line about an event, for people who don't know what a contract is. */
export function describeEvent({ type, data }: HistoryEvent, context: Context): string {
  const { names, view } = context;
  switch (type) {
    case "treasury_initialized":
      return `The treasury was created with ${plural(data.members.length, "member")}`;
    case "deposited":
      return `${names.address(data.from)} deposited ${money(view, data.token, data.amount)}`;
    case "proposal_created":
      return `${names.address(data.proposer)} proposed #${data.proposalId}: ${actionTitle(data.action, context)}`;
    case "proposal_approved":
      return `${names.address(data.approver)} approved #${data.proposalId}`;
    case "proposal_ready":
      return `#${data.proposalId} has its approvals, so its waiting period started`;
    case "approval_revoked":
      return `${names.address(data.approver)} took back their approval of #${data.proposalId}`;
    case "proposal_cancelled":
      return `${names.address(data.by)} cancelled #${data.proposalId}`;
    case "proposal_executed":
      return `${names.address(data.executor)} carried out #${data.proposalId}`;
    case "payment_executed":
      return `Paid ${money(view, data.token, data.amount)} to ${names.address(data.to)}`;
    case "config_updated":
      return `Changed: ${actionTitle(data.action, context)}`;
    case "paused":
      return `${names.address(data.by)} paused all payments`;
    case "proposal_pruned":
      return `#${data.proposalId} was cleared from the contract`;
    case "storage_migrated":
      return "The contract's storage was updated to a new version";
  }
}
