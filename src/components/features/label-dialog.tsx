"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

interface Props {
  /** What is being named, such as a full address or "Department 3". */
  subject: string;
  initial: string;
  onSave: (name: string) => void;
  children: React.ReactNode;
}

/** Give an address or a department a name that only this browser knows. */
export function LabelDialog({ subject, initial, onSave, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <LabelForm
          subject={subject}
          initial={initial}
          onSave={(name) => {
            onSave(name);
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function LabelForm({ subject, initial, onSave }: Omit<Props, "children">) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name);
      }}
    >
      <DialogHeader>
        <DialogTitle>Choose a name</DialogTitle>
        <DialogDescription>Only you see this name, in this browser. It is not stored on the network.</DialogDescription>
      </DialogHeader>
      <p className="bg-muted/40 rounded-lg border p-2 font-mono text-xs break-all">{subject}</p>
      <Field>
        <FieldLabel htmlFor="label-name">Name</FieldLabel>
        <Input id="label-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </Field>
      <DialogFooter>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
}
