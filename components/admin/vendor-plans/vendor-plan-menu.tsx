"use client";

import {
  Archive,
  ArchiveRestore,
  MoreVertical,
  Pencil,
  Star,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  planDeleteBlockedReason,
  type AdminPlanAction,
  type AdminVendorPlan,
} from "@/components/admin/vendor-plans/types";
import { useOfficePhrase } from "@/hooks/use-office-phrase";

interface VendorPlanMenuProps {
  plan: AdminVendorPlan;
  busy?: boolean;
  onAction: (action: AdminPlanAction, plan: AdminVendorPlan) => void;
}

/**
 * The ⋮ menu both catalogue views share. Delete stays in the menu even when it
 * cannot run, greyed out with the reason under it, so the admin sees why and
 * what to do instead.
 */
export function VendorPlanMenu({ plan, busy = false, onAction }: VendorPlanMenuProps) {
  const tp = useOfficePhrase();
  const archived = plan.status === "archived";
  const deleteBlocked = planDeleteBlockedReason(plan);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={busy}
          aria-label={tp("Actions for {name}", { name: plan.name })}
          className="text-muted-foreground hover:text-foreground"
        >
          <MoreVertical className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onSelect={() => onAction("edit", plan)}>
          <Pencil />
          {tp("Edit")}
        </DropdownMenuItem>
        {!archived && !plan.isDefault ? (
          <DropdownMenuItem onSelect={() => onAction("makeDefault", plan)}>
            <Star />
            {tp("Make default")}
          </DropdownMenuItem>
        ) : null}
        {archived ? (
          <DropdownMenuItem onSelect={() => onAction("restore", plan)}>
            <ArchiveRestore />
            {tp("Restore")}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onAction("archive", plan)}>
            <Archive />
            {tp("Archive")}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={Boolean(deleteBlocked)}
          onSelect={() => onAction("delete", plan)}
        >
          <Trash2 />
          {tp("Delete")}
        </DropdownMenuItem>
        {deleteBlocked ? (
          <p className="px-2 pb-1.5 pl-8 text-xs leading-4 text-muted-foreground">
            {deleteBlocked}
          </p>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
