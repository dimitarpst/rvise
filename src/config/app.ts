// The one place the product's name lives. Everything else reads it from here.
export const app = {
  name: "rvise",
  displayName: "rvise",
  tagline: "Learn the lecture by fixing what's wrong with it.",
  description:
    "A study tool for university courses. Students repair deliberately broken diagrams built from their lecture, and the lecturer sees where the class goes wrong.",
  mcpServerName: "rvise",
  version: "0.1.0",
  url: process.env.APP_URL ?? "https://rvise.govrse.app",
  repo: "https://github.com/dimitarpst/rvise",
} as const;

// Level 1 has no loops or parallel edges. A new learner starts here; set it to 1 for a gentler start.
// missesBeforeShown: on an exercise answered with a tap, the miss that ends it with the answer shown.
export const practice = { startLevel: 2, missesBeforeShown: 2 } as const;

// Model used for hints, explanations and reflection feedback. Change it with BEDROCK_MODEL.
export const ai = {
  region: process.env.AWS_DEFAULT_REGION ?? "eu-central-1",
  model: process.env.BEDROCK_MODEL ?? "eu.anthropic.claude-haiku-5-5",
} as const;
