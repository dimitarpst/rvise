import type { SpotView } from "./spot";

// Kept apart from the exercise logic, so the screen that draws an exercise never loads the highlighter.

/**
 * Colours the code the way an editor would. Only how it looks: which piece is which was already decided.
 * If the language isn't known, or the highlighter fails, the code stays one colour.
 */
export async function tinted(view: SpotView): Promise<SpotView> {
  if (view.form !== "code") return view;
  try {
    const { codeToTokensBase, bundledLanguages } = await import("shiki");
    const lang = view.language.toLowerCase();
    if (!(lang in bundledLanguages)) return view;
    const source = view.lines.map((line) => line.map((p) => p.text).join("")).join("\n");
    const [light, dark] = await Promise.all((["github-light", "github-dark"] as const).map((theme) =>
      codeToTokensBase(source, { lang: lang as keyof typeof bundledLanguages, theme })));
    // The highlighter cuts lines its own way, so each of our pieces takes the colour at its first character.
    const at = (tokens: { content: string; color?: string }[], column: number) => {
      let c = 0;
      for (const t of tokens) {
        if (column < c + t.content.length) return t.color;
        c += t.content.length;
      }
      return undefined;
    };
    return {
      ...view,
      lines: view.lines.map((line, li) => {
        let column = 0;
        return line.map((p) => {
          const a = at(light[li] ?? [], column), b = at(dark[li] ?? [], column);
          column += p.text.length;
          return a && b && p.text.trim() ? { ...p, tint: [a, b] as [string, string] } : p;
        });
      }),
    };
  } catch {
    return view;
  }
}
