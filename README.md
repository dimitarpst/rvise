# rvise

A study tool for university courses. The lecturer uploads a lecture once. Students learn it
by fixing deliberately broken diagrams built from that lecture, and the lecturer sees where
the class goes wrong.

Built at hackaTUM 2026 for Reply's "AI on Campus" challenge.

**Status (28 Nov 2026):** the MVP loop works end to end, on the website and over MCP. Live at https://rvise.govrse.app for the duration of the event.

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

- Sign in, join a course with the six-character code from the lecturer, and practice.
- Have their own dashboard: progress per concept, the slips seen so far, what comes next.
- Are anonymous to the lecturer: the lecturer sees class totals, never a name.

**Lecturers**

- Upload the lecture slides as PDF. The concepts and the exercises are read from them.
- Review what was read, remove what they don't agree with, publish, and show the course code.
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

- **In the browser, no account:** open https://rvise.govrse.app/practice and fix the diagram.
- **As a student:** https://rvise.govrse.app/signin, "Try as a student". The dashboard shows your progress, and a box for a course code.
- **As a lecturer:** https://rvise.govrse.app/signin, "Try as a lecturer". Create a course, upload a lecture PDF, review the concepts, publish, and give the code to a student.
- **In Claude:** Settings, Connectors, Add custom connector, address `https://rvise.govrse.app/mcp`, no sign-in. Then ask for a graph theory exercise. The exercise opens as a panel in the chat. A signed-in student starts with the sentence on their dashboard, so the progress is the same in both places.
- **The open demo course:** https://rvise.govrse.app/class shows where the class goes wrong, and https://rvise.govrse.app/log shows every step the system took.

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
| `list_courses` | The courses a learner can practice, and their concepts |
| `join_course` | Joins a lecturer's course with its six-character code |
| `search_lecture` | The slides of the uploaded lecture that match a question, with slide numbers |
| `start_practice` | Makes or resumes a learner |
| `next_exercise` | Opens the next exercise as a panel; picks it from the learner's progress |
| `load_exercise` | The exercise itself. Panel only: the assistant can't see it |
| `submit_fix` | Checks the answer. Panel only: the assistant can't submit for the student |
| `submit_reflection` | Stores the one-sentence reflection and labels it: clear reason or not. Returns feedback and progress |
| `exercise_context` | What the assistant needs to answer the student itself: the concept, the text of the lecture slides, the attempts so far. Not where the mistake is |
| `get_progress` | Mastery per concept and the slips seen so far |
| `class_overview` | Class totals for the lecturer. For a lecturer's own course, only that lecturer gets them |

### Guardrails in code

- The assistant can't see the exercise or submit an answer: those two tools are visible to the panel only.
- What the model reads from a lecture is checked by code before the lecturer sees it: a sentence that can't be found on its slide is dropped, and so is a "changed" sentence that isn't changed (`conceptsFrom` in `src/core/lecture.ts`). Nothing reaches a student until the lecturer publishes.
- In a "find the false sentence" exercise the slide text is the answer, so the assistant doesn't get it until the exercise is solved.
- A course is closed to everyone who hasn't joined with its code. A wrong code and an unpublished course give the same answer.
- A submission that changes a locked part, or the vertex set, is refused before it is graded.
- The next exercise is held back until the reflection is written. The reflection is never refused, but one with no clear reason is recorded: the same idea comes back once more, and the lecturer sees how many students fixed it without being able to say why.
- A hint that names a vertex it shouldn't is thrown away and replaced by a fixed one (`leaks` in `src/core/coach.ts`).
- If the model is slow, down or returns nothing, the fixed hint is used. Checking never needs the model.
- The class view returns counts only, never a learner code, and a lecturer's course shows it to that lecturer only.
- Every call is written to the step log, failures included.

## What is functional, mocked or simulated

| Part | State |
|---|---|
| Five exercise types from the demo lecture (degree, complement, complete bipartite, hypercube, tournament), three levels each | Functional |
| Planting, checking, misconception detection, progress, adaptive next exercise | Functional |
| MCP server and the panel inside the chat | Functional |
| Sign-in for the MCP server at `/mcp/account` (OAuth with PKCE; the assistant opens the website, the student signs in and allows it, no code to type) | Functional. Tested with a scripted client, not yet from inside Claude or ChatGPT |
| Hints, reflection feedback and explanations through Amazon Bedrock | Functional, with a fixed-text fallback |
| Accounts with a student or lecturer role, guest accounts to try it | Functional |
| Google sign-in | Built, switched on by setting `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` |
| Courses with a six-character join code; student and lecturer dashboards | Functional |
| Lecture upload (PDF, several per course), concepts read from it, lecturer review | Functional. PDFs with text only; scanned slides aren't read |
| A diagram exercise for any lecture: a process from the slides as boxes and arrows, one arrow wrong | Functional |
| An exercise type for concepts with no diagram: find the false sentence | Functional |
| Answers grounded in the slide text, with slide numbers; lecture search | Functional |
| Lecturer class view and step log | Functional |
| The open demo courses | "Practical Minimum": three real lectures read by the upload pipeline (`scripts/read-lectures.mts`), reviewed by hand, and loaded as an open course (`scripts/open-course.mts`). "Discrete Maths: Graph Theory": five concepts written by hand, with hand-written diagram types. The lecture files themselves are not in this repository |
| Diagram exercises for a new lecture | The five graph theory types where a concept matches one; a flow diagram where the slides show a process of 4 to 6 steps; the sentence exercise otherwise |
| Connecting an assistant to an account | By a personal code the student says once. No OAuth on the connector yet |
| Editing a concept or sentence as a lecturer | Remove only, no editing yet |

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

Sign-in needs `AUTH_SECRET` (any long random string). Google sign-in appears when `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set; the redirect address to register with Google is `<site>/api/auth/callback/google`.

`npm test` runs the tests:

- every diagram type at every level over 40 seeds (exactly one mistake, a one-edit fix, the same exercise for the same seed), and the sentence and flow exercises over 60 seeds per level;
- both learner paths through the whole loop, refusals, the step log and the hint filter;
- accounts, join codes, and who may see or change what;
- what is kept and dropped from a model's reading of a lecture, lecture search, and the sealed slide text;
- the MCP endpoint itself: the tool list, the panel-only tools, the origin check, and a student joining a course from the chat.

The name, tagline and MCP server name live in `src/config/app.ts`.

### Deploy

One small Ubuntu server. `deploy/setup.sh` installs Node, Caddy (HTTPS) and the service once; `deploy/push.sh` ships the code, builds it and restarts. The server needs an A record pointing at it and ports 80 and 443 open.

## Stack

- Next.js 16 (server components, server actions) and shadcn/ui for the website.
- The official MCP TypeScript SDK and MCP Apps for the server and the chat panel.
- Auth.js for sign-in, unpdf to read lecture PDFs, SQLite (with its built-in full-text search) through Node's built-in driver. Amazon Bedrock for the model.
- The diagram editor is plain SVG, so loops and parallel edges draw properly.

## Demo course

Discrete Maths, graph theory.
