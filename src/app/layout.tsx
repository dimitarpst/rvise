import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
            {user ? (
              <form action={signOutAction} className="flex items-center gap-1 sm:pl-2">
                <span className="hidden text-muted-foreground sm:inline">{user.name}</span>
                <Button type="submit" variant="ghost" size="sm" className="rounded-full">Sign out</Button>
              </form>
            ) : (
              <Button asChild size="sm" className="ml-1 rounded-full px-4">
                <Link href="/signin">Sign in</Link>
              </Button>
            )}
            <ThemeSwitch />
          </nav>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="mx-auto w-full max-w-5xl px-4 py-6 text-sm text-muted-foreground">
          <Link href="/privacy" className="underline">Privacy</Link>
        </footer>
        </Sparks>
        <Toaster position="bottom-center" />
        </Theme>
      </body>
    </html>
  );
}
