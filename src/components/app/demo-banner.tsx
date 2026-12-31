"use client";

import { useState } from "react";
import { FastForward, FlaskConical, RotateCcw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { isDemo } from "@/lib/config";
import { getBackend } from "@/lib/treasury/backend";

export function DemoBanner() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  if (!isDemo) return null;
  const skipDay = async () => {
    getBackend().demo?.skip(86_400_000);
    await queryClient.invalidateQueries();
    toast.success("Moved the demo one day ahead", { description: "Waiting periods and deadlines moved with it." });
  };
  return (
    <div className="bg-chart-4/10 text-foreground flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-1.5 text-xs">
      <FlaskConical className="text-chart-4 hidden size-3.5 shrink-0 sm:block" aria-hidden />
      <span>
        <strong className="font-medium">Demo.</strong> Runs in your browser with the real contract&apos;s rules. No real
        money.
      </span>
      <Button variant="link" size="xs" className="h-auto p-0 text-xs" onClick={skipDay}>
        <FastForward aria-hidden /> Skip a day
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger asChild>
          <Button variant="link" size="xs" className="h-auto p-0 text-xs">
            <RotateCcw aria-hidden /> Reset
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset demo data?</AlertDialogTitle>
            <AlertDialogDescription>
              This restores the sample treasuries and discards anything you created or approved in this browser.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my changes</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                getBackend().demo?.reset();
                await queryClient.resetQueries();
                toast.success("Demo data reset");
              }}
            >
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
