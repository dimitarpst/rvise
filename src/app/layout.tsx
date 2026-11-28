import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { ChevronDown, LogOut } from "lucide-react";
import NextTopLoader from "nextjs-toploader";
import { signOutAction } from "@/app/account-actions";
import { currentUser } from "@/auth";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { app } from "@/config/app";
import "./globals.css";
import { Logo } from "@/components/app/Logo";
import { Backdrop, Sparks } from "@/components/app/motion";
import { Theme, ThemeSwitch } from "@/components/app/Theme";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: app.displayName,
  description: app.description,
  metadataBase: new URL(app.url),
};

const link = "rounded-full px-3 py-1.5 transition-colors hover:bg-secondary";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await currentUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col">
        <Theme>
        <Backdrop />
        <Sparks>
        <NextTopLoader color="var(--mark)" height={3} showSpinner={false} shadow={false} />
        <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-2 gap-y-1 px-4 py-4">
          <Link href={user ? "/home" : "/"} className="rounded-md py-1">
            <Logo className="h-7" />
          </Link>
          <nav className="flex flex-wrap items-center gap-1 text-sm font-medium">
            {user?.role === "lecturer" ? (
              <Link href="/teach" className={link}>Courses</Link>
            ) : user ? (
              <Link href="/dashboard" className={link}>Home</Link>
            ) : (
              <Link href="/practice" className={link}>Try it</Link>
            )}
            <Link href="/connect" className={link}>Use in your AI</Link>
            <Link href="/privacy" className={link}>Privacy</Link>
            {user ? (
              // The account: the name, and on hover or focus a small menu under it.
              <div className="group relative">
                <button type="button" aria-haspopup="menu" className={`${link} inline-flex items-center gap-1 text-muted-foreground group-hover:bg-secondary group-focus-within:bg-secondary`}>
                  <span className="max-w-40 truncate">{user.name}</span>
                  <ChevronDown className="size-4 transition-transform duration-200 group-hover:rotate-180 group-focus-within:rotate-180" aria-hidden="true" />
                </button>
                <div className="invisible absolute top-full right-0 z-20 translate-y-1 pt-1.5 opacity-0 transition duration-150 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100">
                  <form action={signOutAction} role="menu" className="min-w-40 rounded-2xl border bg-popover p-1 text-popover-foreground shadow-lg">
                    <button type="submit" role="menuitem" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-secondary">
                      <LogOut className="size-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <Button asChild size="sm" className="ml-1 rounded-full px-4">
                <Link href="/signin">Sign in</Link>
              </Button>
            )}
            <ThemeSwitch />
          </nav>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
        </Sparks>
        <Toaster position="bottom-center" />
        </Theme>
      </body>
    </html>
  );
}
