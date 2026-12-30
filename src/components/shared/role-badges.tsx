import { type RoleMask, roleNames } from "@stellarsafe/sdk";
import { Badge } from "@/components/ui/badge";
import { ROLE_TEXT } from "@/lib/treasury/describe";

export function RoleBadges({ roles }: { roles: RoleMask }) {
  return (
    <span className="flex flex-wrap gap-1">
      {roleNames(roles).map((r) => (
        <Badge key={r} variant="secondary">
          {ROLE_TEXT[r].label}
        </Badge>
      ))}
    </span>
  );
}
