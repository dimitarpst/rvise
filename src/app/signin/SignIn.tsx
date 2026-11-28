"use client";

import { useTransition } from "react";
import { googleSignIn, guestSignIn } from "@/app/account-actions";
import { Button } from "@/components/ui/button";
import type { Role } from "@/core/accounts";

const GUESTS: Record<Role, string> = { student: "Try as a student", lecturer: "Try as a lecturer" };

/**
 * `lead` is who the visitor said they are on the way here; their button comes first and is the filled one.
 * With `next` (a course's join page) only students sign in here, and they go back there afterwards.
 */
export function SignIn({ google, storageKey, lead, next }: { google: boolean; storageKey: string; lead: Role; next?: string }) {
  const [busy, start] = useTransition();
  const order: Role[] = next ? ["student"] : lead === "lecturer" ? ["lecturer", "student"] : ["student", "lecturer"];
  const guest = (role: Role) => start(() => guestSignIn(role, role === "student" ? localStorage.getItem(storageKey) : null, next));
  return (
    <div className="grid gap-3">
      {google && (
        <>
          <Button size="lg" className="rounded-full" disabled={busy} onClick={() => start(() => googleSignIn(lead, next))}>
            Continue with Google
          </Button>
          <p className="text-center text-sm text-muted-foreground">or without an account</p>
        </>
      )}
      <div className={`grid gap-3 ${next ? "" : "sm:grid-cols-2"}`}>
        {order.map((role, i) => (
          <Button key={role} size="lg" variant={i === 0 && !google ? "default" : "outline"} className="rounded-full" disabled={busy} onClick={() => guest(role)}>
            {next ? "Continue as a guest" : GUESTS[role]}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        A guest account is gone once you sign out.{google ? " Sign in with Google to keep your progress on every device." : ""}
      </p>
    </div>
  );
}
