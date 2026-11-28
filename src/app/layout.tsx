import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { signOutAction } from "@/app/account-actions";
import { currentUser } from "@/auth";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { app } from "@/config/app";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: app.displayName,
  description: app.description,
};

const link = "rounded-full px-3 py-1.5 hover:bg-secondary";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await currentUser();
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-4">
          <Link href={user ? "/home" : "/"} className="font-mono text-xl font-bold tracking-tight">
            <span className="text-mark">[</span>
            {app.name}
            <span className="text-mark">]</span>
          </Link>
          <nav className="flex flex-wrap items-center gap-1 text-sm font-medium">
            {user?.role === "lecturer" ? (
              <Link href="/teach" className={link}>My courses</Link>
            ) : (
              <>
                {user && <Link href="/dashboard" className={link}>Dashboard</Link>}
                <Link href="/practice" className={link}>Practise</Link>
              </>
            )}
            {!user && <Link href="/class" className={link}>Class view</Link>}
            <Link href="/connect" className={link}>Use in Claude</Link>
            {user ? (
              <form action={signOutAction} className="flex items-center gap-1 pl-2">
                <span className="hidden text-muted-foreground sm:inline">{user.name}</span>
                <Button type="submit" variant="ghost" size="sm" className="rounded-full">Sign out</Button>
              </form>
            ) : (
              <Button asChild size="sm" className="ml-2 rounded-full px-4">
                <Link href="/signin">Sign in</Link>
              </Button>
            )}
          </nav>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
        <Toaster position="bottom-center" />
      </body>
    </html>
  );
}
