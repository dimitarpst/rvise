"use client";

import { useState, useTransition, type FormEvent } from "react";
import { emailSignIn, googleSignIn, guestSignIn } from "@/app/account-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Role } from "@/core/accounts";

const GUESTS: Record<Role, string> = { student: "Try as a student", lecturer: "Try as a lecturer" };

/** Google's own mark, in its four colours, as its sign-in button guidelines ask for. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" className="size-[18px] shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2045c0-.6381-.0573-1.2518-.1636-1.8409H9v3.4814h4.8436c-.2086 1.125-.8427 2.0782-1.7959 2.7164v2.2581h2.9087c1.7018-1.5668 2.6836-3.874 2.6836-6.615z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.4673-.8059 5.9564-2.1805l-2.9087-2.2581c-.8059.54-1.8368.8591-3.0477.8591-2.3441 0-4.3282-1.5832-5.036-3.7105H.9573v2.3318C2.4382 15.9832 5.4818 18 9 18z" />
      <path fill="#FBBC05" d="M3.964 10.71c-.18-.54-.2823-1.1168-.2823-1.71s.1023-1.17.2823-1.71V4.9582H.9573C.3477 6.1732 0 7.5477 0 9s.3477 2.8268.9573 4.0418L3.964 10.71z" />
      <path fill="#EA4335" d="M9 3.5795c1.3214 0 2.5077.4541 3.4405 1.346l2.5813-2.5814C13.4632.8918 11.4259 0 9 0 5.4818 0 2.4382 2.0168.9573 4.9582L3.964 7.29C4.6718 5.1627 6.6559 3.5795 9 3.5795z" />
    </svg>
  );
}

const Or = ({ children }: { children: string }) => (
  <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">{children}</p>
);

/**
 * `lead` is who the visitor said they are on the way here; their button comes first and is the filled one.
 * With `next` (a course's join page) only students sign in here, and they go back there afterwards.
 */
export function SignIn({ google, storageKey, lead, next }: { google: boolean; storageKey: string; lead: Role; next?: string }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const order: Role[] = next ? ["student"] : lead === "lecturer" ? ["lecturer", "student"] : ["student", "lecturer"];
  const guest = (role: Role) => start(() => guestSignIn(role, role === "student" ? localStorage.getItem(storageKey) : null, next));
  const withEmail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    start(async () => {
      const r = await emailSignIn(String(form.get("email") ?? ""), String(form.get("password") ?? ""), lead, next);
      if (r && !r.ok) setError(r.error);
    });
  };
  return (
    <div className="grid gap-4">
      {google && (
        <>
          {/* Google's sign-in button: its colours, its mark, its wording. Light and dark as Google specifies them. */}
          <button
            type="button"
            disabled={busy}
            onClick={() => start(() => googleSignIn(lead, next))}
            className="flex h-11 items-center justify-center gap-3 rounded-full border border-[#747775] bg-white px-4 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-[#f2f2f2] disabled:opacity-60 dark:border-[#8e918f] dark:bg-[#131314] dark:text-[#e3e3e3] dark:hover:bg-[#232324]"
            style={{ fontFamily: "Roboto, Arial, sans-serif" }}
          >
            <GoogleMark />
            Continue with Google
          </button>
          <Or>or with your email</Or>
        </>
      )}

      <form onSubmit={withEmail} className="grid gap-3" noValidate>
        <div className="grid gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@university.edu" className="h-11 rounded-2xl px-4" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required minLength={8} placeholder="At least 8 characters" className="h-11 rounded-2xl px-4" aria-invalid={!!error} />
        </div>
        {error && <p role="alert" className="text-sm text-mark">{error}</p>}
        <Button type="submit" size="lg" className="rounded-full" disabled={busy}>
          Continue with email
        </Button>
        <p className="text-sm text-muted-foreground">New here? The same form makes your account. No confirmation mail.</p>
      </form>

      <Or>or without an account</Or>
      <div className={`grid gap-3 ${next ? "" : "sm:grid-cols-2"}`}>
        {order.map((role) => (
          <Button key={role} size="lg" variant="outline" className="rounded-full" disabled={busy} onClick={() => guest(role)}>
            {next ? "Continue as a guest" : GUESTS[role]}
          </Button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">A guest account is gone once you sign out.</p>
    </div>
  );
}
