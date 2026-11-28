import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { app } from "@/config/app";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: app.displayName,
  description: app.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4">
          <Link href="/" className="font-mono text-xl font-bold tracking-tight">
            <span className="text-mark">[</span>
            {app.name}
            <span className="text-mark">]</span>
          </Link>
          <nav className="flex gap-1 text-sm font-medium">
            <Link href="/practice" className="rounded-full px-3 py-1.5 hover:bg-secondary">Practise</Link>
            <Link href="/class" className="rounded-full px-3 py-1.5 hover:bg-secondary">Class view</Link>
            <Link href="/connect" className="rounded-full px-3 py-1.5 hover:bg-secondary">Use in Claude</Link>
          </nav>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
      </body>
    </html>
  );
}
