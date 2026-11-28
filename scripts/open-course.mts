// Loads a reviewed course file (from scripts/read-lectures.mts) as an open course: no lecturer, no join code,
// anyone can practice it. The newest open course is the one a visitor gets by default.
//   npx tsx scripts/open-course.mts reviewed.json [course-id]
// Loading the same id again replaces its concepts and slides and keeps students' progress.
import { readFileSync } from "node:fs";
import type { Concept, Course } from "@/core/course";
import { db } from "@/core/db";
import { lectureFiles, storeSlides } from "@/core/lecture";

const [path, givenId] = process.argv.slice(2);
if (!path) {
  console.error("usage: npx tsx scripts/open-course.mts reviewed.json [course-id]");
  process.exit(1);
}
const { title, files, concepts } = JSON.parse(readFileSync(path, "utf8")) as { title: string; files: { file: string; pages: string[] }[]; concepts: Concept[] };
const id = givenId ?? title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const course: Course = { id, title, lecture: files.length === 1 ? files[0].file : `${files.length} lectures`, concepts };
const d = db();
const owned = d.prepare("SELECT owner FROM courses WHERE id = ?").get(id) as { owner: string | null } | undefined;
if (owned?.owner) {
  console.error(`"${id}" is a lecturer's course. Pick another id.`);
  process.exit(1);
}
d.prepare("INSERT INTO courses (id, title, data, status) VALUES (?, ?, ?, 'published') ON CONFLICT (id) DO UPDATE SET title = excluded.title, data = excluded.data")
  .run(id, title, JSON.stringify(course));
for (const f of lectureFiles(id)) if (!files.some((x) => x.file === f.file)) storeSlides(id, f.file, []);
for (const f of files) storeSlides(id, f.file, f.pages);
console.log(`Open course "${title}" (${id}): ${concepts.length} concepts, ${lectureFiles(id).map((f) => `${f.file} (${f.slides} slides)`).join(", ")}`);
