import type { Metadata } from "next";
import { app } from "@/config/app";
import { Practice } from "./Practice";

export const metadata: Metadata = { title: `Practise · ${app.displayName}` };

// /practice?concept=tournament opens that concept, for demos and testing.
export default async function PracticePage({ searchParams }: PageProps<"/practice">) {
  const { concept } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <Practice storageKey={`${app.name}.learner`} concept={typeof concept === "string" ? concept : undefined} />
    </main>
  );
}
