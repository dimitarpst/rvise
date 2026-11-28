// Reads lecture files with the same pipeline a lecturer's upload uses, and writes the result to a file for review.
//   npx tsx scripts/read-lectures.mts "Course title" out.json "1 First lecture=path/a.pdf" "2 Second=path/b.pdf"
// Nothing is stored: it runs in a throwaway database. Review the file, then load it with scripts/open-course.mts.
// Slides exported as an HTML page (one <section> per slide) are accepted too.
process.env.DATABASE_FILE = ":memory:";
import { readFileSync, writeFileSync } from "node:fs";

const [title, out, ...inputs] = process.argv.slice(2);
if (!title || !out || !inputs.length) {
  console.error('usage: npx tsx scripts/read-lectures.mts "Course title" out.json "Name=file.pdf" ...');
  process.exit(1);
}
const { courseForOwner, createCourse, guest } = await import("@/core/accounts");
const { addLecture, proposeConcepts, readPdf } = await import("@/core/lecture");

const htmlSlides = (html: string) =>
  html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").split(/<section/).slice(1)
    .map((s) => s.replace(/^[^>]*>/, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ").trim());

const lecturer = await guest("web", "lecturer");
const course = await createCourse("web", lecturer.id, title);
const files: { file: string; pages: string[] }[] = [];
for (const input of inputs) {
  const [name, path] = input.includes("=") ? [input.slice(0, input.indexOf("=")), input.slice(input.indexOf("=") + 1)] : [input.replace(/^.*[\\/]/, ""), input];
  const pages = /\.html?$/i.test(path) ? htmlSlides(readFileSync(path, "utf8")) : await readPdf(new Uint8Array(readFileSync(path)));
  const { file } = await addLecture("web", lecturer.id, course.courseId, `${name}.pdf`, pages);
  files.push({ file, pages });
  try {
    const read = await proposeConcepts("web", lecturer.id, course.courseId, file);
    console.log(`${file}: ${read.added.length} concepts, ${read.dropped.length} items dropped by the checks`);
  } catch (e) {
    console.log(`${file}: ${(e as Error).message}`);
  }
}
const concepts = courseForOwner(lecturer.id, course.courseId).course.concepts;
writeFileSync(out, JSON.stringify({ title, files, concepts }, null, 1));
console.log(`${concepts.length} concepts written to ${out}. Review them before loading.`);
