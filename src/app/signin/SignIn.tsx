"use client";

import { useTransition } from "react";
import { googleSignIn, guestSignIn } from "@/app/account-actions";
import { Button } from "@/components/ui/button";

export function SignIn({ google, storageKey }: { google: boolean; storageKey: string }) {
  const [busy, start] = useTransition();
  return (
    <div className="grid gap-3">
      {google && (
        <>
          <Button size="lg" className="rounded-full" disabled={busy} onClick={() => start(() => googleSignIn())}>
            Continue with Google
          </Button>
          <p className="text-center text-sm text-muted-foreground">or try it without an account</p>
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Button size="lg" variant={google ? "outline" : "default"} className="rounded-full" disabled={busy}
          onClick={() => start(() => guestSignIn("student", localStorage.getItem(storageKey)))}>
          Try as a student
        </Button>
        <Button size="lg" variant="outline" className="rounded-full" disabled={busy} onClick={() => start(() => guestSignIn("lecturer"))}>
          Try as a lecturer
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        A guest account lives in this browser only. {google ? "Sign in with Google to keep your progress on every device." : ""}
      </p>
    </div>
  );
}
