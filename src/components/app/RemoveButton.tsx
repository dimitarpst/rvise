"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { removeConceptAction, removeStatementAction } from "@/app/account-actions";
import { Button } from "@/components/ui/button";

/** Removes a concept, or one sentence of it when a statementId is given. */
export function RemoveButton({ courseId, conceptId, statementId, label }: { courseId: string; conceptId: string; statementId?: string; label: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  const remove = () =>
    start(async () => {
      const r = statementId ? await removeStatementAction(courseId, conceptId, statementId) : await removeConceptAction(courseId, conceptId);
      if (!r.ok) return void toast.error(r.error);
      router.refresh();
    });
  return (
    <Button variant="ghost" size="sm" className="rounded-full text-muted-foreground" disabled={busy} onClick={remove}>
      {busy ? "Removing…" : label}
    </Button>
  );
}
