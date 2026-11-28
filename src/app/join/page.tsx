import type { Metadata } from "next";
import Link from "next/link";
import { CodeBoxes } from "@/components/app/CodeBoxes";
import { app } from "@/config/app";
import { JOIN_CODE_LENGTH } from "@/core/accounts";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Join a course · ${app.displayName}` };

// Where a student starts when all they have is the code on the projector.
export default function Join() {
  return (
    <Stage className="mx-auto grid w-full max-w-md gap-6 px-4 py-14">
      <div>
        <Title text="Join your course" />
        <p className="mt-1 text-muted-foreground">Type the {JOIN_CODE_LENGTH}-character code your lecturer showed.</p>
      </div>
      <CodeBoxes length={JOIN_CODE_LENGTH} />
      <p className="text-sm text-muted-foreground">
        No code? <Link href="/practice" className="underline">Try the open demo course</Link>.
      </p>
    </Stage>
  );
}
