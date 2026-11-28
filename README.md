# [sic]

*Working name. In print, "[sic]" marks a mistake that was left in on purpose.*

A study tool for university courses. The lecturer uploads a lecture once. Students learn it
by fixing deliberately broken diagrams built from that lecture, and the lecturer sees where
the class goes wrong.

Built at hackaTUM 2026 for Reply's "AI on Campus" challenge.

**Status (28 Nov 2026):** the MVP loop works end to end, on the website and over MCP. Live at https://sic.govrse.app for the duration of the event.

## The problem

AI explains everything on request, so students feel they understand and then can't do it
alone in the exam. In a field experiment with about 1,000 students, access to a plain GPT
chat raised practice scores and lowered later exam scores
([Bastani et al., PNAS 2025](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/)).

The lecturer has the opposite problem: students ask an AI instead of asking in the lecture
hall, so the lecturer never learns what the class didn't understand.

## The idea

The AI doesn't hand the student an explanation. It hands them a diagram of a concept from
their own lecture with one planted mistake, and the student repairs it.

One round:

1. **Challenge:** a diagram from the lecture with exactly one planted mistake.
2. **Action:** the student fixes it by hand (drag, connect, correct).
3. **Feedback:** the AI says which step of the reasoning broke and gives a hint, not the answer.
4. **Reflection:** the student writes one sentence on why the first attempt was wrong.
5. **Progress:** the next exercise is harder and targets what was just missed.

The AI also explains when asked, but always in context: it knows which exercise the student
is on, what they tried, what they got wrong and which part of the lecture it comes from. It
is never a blank chat.

## Who uses it

**Students**

- Join a course and practise. Anonymous by default.
- Can create their own course from their own material if the lecturer hasn't set one up.

**Lecturers**

- Upload the lecture material once.
- See which concepts the class gets wrong, as class totals.
- Use that to open the next lecture, fix a slide or brief the tutors.

## How it is delivered

- **MCP server (the core):** holds the course, generates and checks the exercises, grades
  attempts and keeps progress. It works inside the AI assistant the student already uses,
  and the exercise appears as an interactive panel in the chat.
- **Website (thin):** the same exercises in a browser, so anyone can try it without
  connecting anything, plus the lecturer's upload and class view.

## Why this is not a chat wrapper

- The mistake is planted and checked by code, so exactly one thing is wrong and grading is exact.
- The student is graded on what they did to the diagram, not on a message they typed.
- Progress persists across sessions and flows to the lecturer as a class picture.

## MVP scope

In:

- One exercise type: fix the broken diagram.
- One preloaded demo course.
- Two learner paths in the demo: a correct fix, and a misconception.
- The lecturer's class view, updating from those attempts.

Out for now:

- More exercise types.
- Helping lecturers create presentations.

## Try it

- **In the browser:** open https://sic.govrse.app/practice and fix the diagram.
- **In Claude:** Settings, Connectors, Add custom connector, address `https://sic.govrse.app/mcp`, no sign-in. Then ask for a graph theory exercise. The exercise opens as a panel in the chat.
- **As the lecturer:** https://sic.govrse.app/class shows where the class goes wrong, and https://sic.govrse.app/log shows every step the system took.

### Demo: two learner paths

1. **A correct fix.** Open an exercise, find the wrong degree label, correct it, write the reflection. The next exercise is a new concept.
2. **A misconception.** Fix the first exercise so the level goes up and a loop appears. Then lower the label of the vertex with the loop by one, as if a loop counted once. The feedback names step 3 of the reasoning, the hint asks about the ends of the loop, and after the round the next exercise is built around a loop. The class view now lists "counts a loop as one".

## How it works

```
 Claude (web, desktop, mobile)               Browser
   chat + exercise panel (iframe)              student page, class view, step log
        | POST /mcp                                 | server actions
        v                                           v
 +------------------- Next.js, one Node process -------------------+
 |  src/app/mcp + src/mcp   MCP tools and the panel resource       |
 |  src/app                 the website                            |
 |            both call the same functions in  src/core            |
 |  src/core  graph model, templates, planting, checking,          |
 |            progress, step log, the coach (Bedrock)              |
 |            SQLite file                    Amazon Bedrock        |
 +-----------------------------------------------------------------+
```

- **The mistake is planted by code.** Each exercise type is a correct diagram plus a rule (`src/core/templates.ts`). A seeded mutation changes one thing, and the generator only accepts it if the rule then reports exactly one finding and one allowed edit repairs it (`src/core/exercise.ts`).
- **The fix is checked by code.** The same rule runs on the submitted diagram. A wrong fix is matched against known wrong ideas, such as counting a loop once.
- **The model only words things.** It writes the hint, the answer to the reflection and the explanation. It never grades, and until an exercise is solved it is not told where the mistake is.
- **The exercise screen exists once** (`src/exercise`). The website renders it directly; `npm run build:panel` packs it into a single HTML file that the MCP server serves as an MCP App.

### MCP tools

| Tool | Does |
|---|---|
| `list_courses` | Courses and their concepts |
| `start_practice` | Makes or resumes an anonymous learner |
| `next_exercise` | Opens the next exercise as a panel; picks it from the learner's progress |
| `load_exercise` | The diagram. Panel only: the assistant can't see it |
| `submit_fix` | Checks a repaired diagram. Panel only: the assistant can't submit for the student |
| `submit_reflection` | Stores the one-sentence reflection and labels it: clear reason or not. Returns feedback and progress |
| `exercise_context` | What the assistant needs to answer the student itself: the concept, the lecture, the attempts so far. Not where the mistake is |
| `get_progress` | Mastery per concept and the slips seen so far |
| `class_overview` | Class totals for the lecturer |

### Guardrails in code

- The assistant can't see the diagram or submit a fix: those two tools are visible to the panel only.
- A submission that changes a locked part, or the vertex set, is refused before it is graded.
- The next exercise is held back until the reflection is written. The reflection is never refused, but one with no clear reason is recorded: the same idea comes back once more, and the lecturer sees how many students fixed it without being able to say why.
- A hint that names a vertex it shouldn't is thrown away and replaced by a fixed one (`leaks` in `src/core/coach.ts`).
- If the model is slow, down or returns nothing, the fixed hint is used. Checking never needs the model.
- The class view returns counts only, never a learner code.
- Every call is written to the step log, failures included.

## What is functional, mocked or simulated

| Part | State |
|---|---|
| Five exercise types from the demo lecture (degree, complement, complete bipartite, hypercube, tournament), three levels each | Functional |
| Planting, checking, misconception detection, progress, adaptive next exercise | Functional |
| MCP server and the panel inside the chat | Functional |
| Hints, reflection feedback and explanations through Amazon Bedrock | Functional, with a fixed-text fallback |
| Lecturer class view and step log | Functional |
| The demo course | Preloaded: its concepts were written by hand from the lecture |
| Lecturer upload of new material, and generating a course from it | Not built |
| Lecturer sign-in | Not built: the class view is open |

## Run it

Needs Node 24.

```
npm install
npm run build:panel
npm run dev
```

Open http://localhost:3000. Without AWS credentials everything works and hints use the fixed text. For model-written hints, put these in `.env.local`:

```
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_DEFAULT_REGION=eu-central-1
BEDROCK_MODEL=eu.anthropic.claude-haiku-5-5
```

`npm test` runs the tests: every exercise type at every level over 40 seeds (exactly one mistake, a one-edit fix, the same exercise for the same seed), both learner paths through the whole loop, refusals, the step log and the hint filter.

The name, tagline and MCP server name live in `src/config/app.ts`.

### Deploy

One small Ubuntu server. `deploy/setup.sh` installs Node, Caddy (HTTPS) and the service once; `deploy/push.sh` ships the code, builds it and restarts. The server needs an A record pointing at it and ports 80 and 443 open.

## Stack

- Next.js 16 (server components, server actions) and shadcn/ui for the website.
- The official MCP TypeScript SDK and MCP Apps for the server and the chat panel.
- SQLite through Node's built-in driver. Amazon Bedrock for the model.
- The diagram editor is plain SVG, so loops and parallel edges draw properly.

## Still open

- The final name.

## Demo course

Discrete Maths, graph theory.
