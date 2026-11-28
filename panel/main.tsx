import { ExerciseSkeleton } from "@/exercise/ExerciseSkeleton";
import { useApp } from "@modelcontextprotocol/ext-apps/react";
import type { App } from "@modelcontextprotocol/ext-apps";
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { app as config } from "@/config/app";
import type { PlayerApi } from "@/exercise/api";
import { ExercisePlayer } from "@/exercise/ExercisePlayer";
import "@/exercise/exercise.css";
import "./panel.css";

// The exercise screen inside a chat. Everything goes through the host: the diagram is loaded and
// checked by calling the server's tools, and the page makes no network requests of its own.

type ToolResult = { isError?: boolean; content?: { type: string; text?: string }[]; structuredContent?: unknown };

const textOf = (r: ToolResult) => r.content?.find((c) => c.type === "text")?.text ?? "";

function playerApi(app: App): PlayerApi {
  const call = async <T,>(name: string, args: Record<string, unknown>): Promise<T> => {
    const r = (await app.callServerTool({ name, arguments: args })) as ToolResult;
    if (r.isError) throw new Error(textOf(r) || "The server refused that.");
    return (r.structuredContent ?? JSON.parse(textOf(r))) as T;
  };
  return {
    load: (exerciseId) => call("load_exercise", { exerciseId }),
    submit: (exerciseId, learnerCode, answer) => call("submit_fix", { exerciseId, learnerCode, ...("pick" in answer ? answer : { graph: answer }) }),
    reflect: (exerciseId, learnerCode, text) => call("submit_reflection", { exerciseId, learnerCode, text }),
    // The next exercise is asked for in the chat, so it opens as a new panel under the conversation.
    // If the host won't take a message from the panel, it opens here instead.
    next: async (learnerCode, courseId) => {
      try {
        const sent = await app.sendMessage({ role: "user", content: [{ type: "text", text: "Next exercise, please." }] });
        if (!sent.isError) return null;
      } catch {
        // Fall through to opening it in place.
      }
      return call("next_exercise", { learnerCode, courseId });
    },
    note: (text) => {
      app.updateModelContext({ content: [{ type: "text", text }] }).catch(() => {});
    },
  };
}

const setTheme = (theme: unknown) => {
  if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
};

function Panel() {
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { app, isConnected, error } = useApp({
    appInfo: { name: config.mcpServerName, version: config.version },
    capabilities: {},
    onAppCreated: (created) => {
      created.ontoolresult = (result) => {
        const r = result as ToolResult;
        const id = (r.structuredContent as { exerciseId?: string } | undefined)?.exerciseId;
        if (r.isError || !id) setProblem(textOf(r) || "No exercise was opened.");
        else {
          setProblem(null);
          setExerciseId(id);
        }
      };
      created.onhostcontextchanged = (ctx) => setTheme(ctx.theme);
    },
  });
  const api = useMemo(() => (app ? playerApi(app) : null), [app]);
  if (app && isConnected) setTheme(app.getHostContext()?.theme);

  if (error) return <div className="sx sx-card sx-loading">Couldn’t connect to the chat: {error.message}</div>;
  if (problem) return <div className="sx sx-card sx-loading">{problem}</div>;
  if (!api || !exerciseId) return <ExerciseSkeleton label="Opening the exercise" />;
  return <ExercisePlayer api={api} exerciseId={exerciseId} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Panel />
  </StrictMode>,
);
