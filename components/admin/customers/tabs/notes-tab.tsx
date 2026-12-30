"use client";

import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { CustomerTabProps } from "../customer-detail-types";
import { useOfficePhrase } from "@/hooks/use-office-phrase";

export function NotesTab({ form, setField, readOnly }: CustomerTabProps) {
  const tp = useOfficePhrase();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{tp("Internal Notes")}</CardTitle>
        <CardDescription>
          {tp("Private notes that are only visible to admins and staff")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Textarea
          value={form.notes}
          onChange={(e) => setField("notes", e.target.value)}
          placeholder={tp("Support context, buying behavior, escalation notes...")}
          rows={10}
          maxLength={2000}
          disabled={readOnly}
        />
        <p className="mt-2 text-right text-xs text-muted-foreground">
          {form.notes.length}/2000
        </p>
      </CardContent>
    </Card>
  );
}
