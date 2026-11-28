import { currentUser } from "@/auth";
import { Refused } from "@/core/base";
import { addLecture, readPdf } from "@/core/lecture";

const MAX_BYTES = 30 * 1024 * 1024;

/** A lecturer uploads one lecture PDF to their course. The text of each slide is stored; the file itself is not kept. */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    const form = await request.formData();
    const courseId = form.get("courseId");
    const file = form.get("file");
    if (typeof courseId !== "string" || !(file instanceof File)) throw new Refused("Choose a PDF file.");
    if (file.size > MAX_BYTES) throw new Refused("That file is larger than 30 MB.");
    const pages = await readPdf(new Uint8Array(await file.arrayBuffer()));
    return Response.json(await addLecture("web", user.id, courseId, file.name, pages));
  } catch (e) {
    if (e instanceof Refused) return Response.json({ error: e.message }, { status: 400 });
    console.error(e);
    return Response.json({ error: "Something went wrong on the server. Try again." }, { status: 500 });
  }
}
