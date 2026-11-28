import type { Metadata } from "next";
import { app } from "@/config/app";
import { Stage, Title } from "@/components/app/motion";

export const metadata: Metadata = { title: `Privacy · ${app.displayName}` };

const REPO = app.repo;

// What the app keeps about people, in plain words. Keep this in step with the code.
export default function Privacy() {
  return (
    <Stage className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-10 text-[15px] leading-relaxed">
      <div>
        <Title text="Privacy" />
        <p className="mt-1 text-muted-foreground">
          {app.displayName} is a student project built at hackaTUM 2026. This page says what it keeps about you and why.
        </p>
      </div>

      <section className="grid gap-2">
        <h2 className="text-xl font-semibold">What we keep</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>If you sign in with Google: your name and email address, so you can sign in again and keep your progress. Nothing else from your Google account.</li>
          <li>If you try it as a guest: a random code instead of a name.</li>
          <li>Your practice: the exercises you were given, your answers, and the sentences you wrote on why something was wrong.</li>
          <li>The courses you joined. For lecturers: the courses you made and the lecture files you uploaded (we keep the text of each slide, not the file).</li>
          <li>A log of the steps the system took, used to find mistakes in the app.</li>
        </ul>
      </section>

      <section className="grid gap-2">
        <h2 className="text-xl font-semibold">Who sees it</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Your lecturer sees class totals, such as how many students got a concept right on the first try, and a few of the sentences students wrote on why something was wrong, with no name or code next to them. Never your name, your email or which answers were yours. So don&rsquo;t put your name in those sentences.</li>
          <li>The step log is public, so anyone can see that the system works as described. It shows what happened, not who it was or what they wrote.</li>
          <li>To word hints and replies, the text of the exercise and of what you wrote is sent to a language model (Claude, through Amazon Bedrock in Frankfurt). It is not used to train models.</li>
          <li>If you use {app.displayName} inside an AI assistant, that assistant&rsquo;s own privacy terms also apply to your chat.</li>
          <li>We don&rsquo;t sell or share your data with anyone else, and there are no ads or trackers.</li>
        </ul>
      </section>

      <section className="grid gap-2">
        <h2 className="text-xl font-semibold">Where and how long</h2>
        <p>
          The data is stored on one server at Amazon Web Services in Frankfurt (Germany). This is a hackathon prototype: the server and everything on it will
          be deleted after the event.
        </p>
      </section>

      <section className="grid gap-2">
        <h2 className="text-xl font-semibold">Questions or deletion</h2>
        <p>
          Open an issue at{" "}
          <a href={REPO} className="underline">
            {REPO.replace("https://", "")}
          </a>{" "}
          and we will delete your data.
        </p>
      </section>
    </Stage>
  );
}
