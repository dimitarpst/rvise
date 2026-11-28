import type { Metadata } from "next";
import { app } from "@/config/app";
import { Practice } from "./Practice";

export const metadata: Metadata = { title: `Practise · ${app.displayName}` };

export default function PracticePage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <Practice storageKey={`${app.name}.learner`} />
    </main>
  );
}
