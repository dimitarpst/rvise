// The one place the product's name lives. Everything else reads it from here.
export const app = {
  name: "sic",
  displayName: "[sic]",
  tagline: "Learn the lecture by fixing what's wrong with it.",
  description:
    "A study tool for university courses. Students repair deliberately broken diagrams built from their lecture, and the lecturer sees where the class goes wrong.",
  mcpServerName: "sic",
  version: "0.1.0",
  url: process.env.APP_URL ?? "https://sic.govrse.app",
} as const;

// Model used for hints, explanations and reflection feedback. Change it with BEDROCK_MODEL.
export const ai = {
  region: process.env.AWS_DEFAULT_REGION ?? "eu-central-1",
  model: process.env.BEDROCK_MODEL ?? "eu.anthropic.claude-haiku-5-5",
} as const;
