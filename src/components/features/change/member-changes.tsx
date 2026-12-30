"use client";

import type { Member } from "@stellarsafe/sdk";
import { Pencil, UserMinus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isStellarAddress } from "@/lib/stellar/address";
import { setAddressLabel } from "@/lib/treasury/labels";
import { ChangeDialog, type ChangeProps } from "./change-dialog";
import { AddressField, RolesField, TextField } from "./fields";

export function AddMember(props: ChangeProps) {
  return (
    <ChangeDialog
      {...props}
      trigger={
        <Button>
          <UserPlus aria-hidden /> Add member
        </Button>
      }
      title="Add a member"
      start={{ address: "", name: "", roles: 0 }}
      build={({ address, roles }) =>
        isStellarAddress(address.trim()) && roles > 0 ? { type: "AddMember", member: address.trim(), roles } : undefined
      }
      onProposed={({ address, name }) => name.trim() && setAddressLabel(address.trim(), name)}
      fields={(v, set) => (
        <>
          <AddressField
            label="Their wallet address"
            value={v.address}
            onChange={(address) => set({ address })}
            hint="Ask them to send it to you, and check it with them another way."
          />
          <TextField
            label="Name (optional)"
            value={v.name}
            onChange={(name) => set({ name })}
            hint="Only you see this name, in this browser."
          />
          <RolesField roles={v.roles} onChange={(roles) => set({ roles })} />
        </>
      )}
    />
  );
}

export function ChangeRoles({ member, ...props }: ChangeProps & { member: Member }) {
  const name = props.names.address(member.address);
  return (
    <ChangeDialog
      {...props}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Change ${name}'s roles`}>
          <Pencil />
        </Button>
      }
      title={`Change ${name}'s roles`}
      start={{ roles: member.roles }}
      build={({ roles }) => (roles > 0 ? { type: "UpdateMember", member: member.address, roles } : undefined)}
      fields={(v, set) => <RolesField roles={v.roles} onChange={(roles) => set({ roles })} />}
    />
  );
}

export function RemoveMember({ member, ...props }: ChangeProps & { member: Member }) {
  const name = props.names.address(member.address);
  return (
    <ChangeDialog
      {...props}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${name}`}>
          <UserMinus />
        </Button>
      }
      title={`Remove ${name}`}
      description="They lose all their roles, and approvals they gave stop counting."
      start={{}}
      build={() => ({ type: "RemoveMember", member: member.address })}
    />
  );
}
