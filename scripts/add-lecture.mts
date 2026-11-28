// Stores the slides of a lecture PDF for a course that has no lecturer account, such as the open demo course.
//   npx tsx scripts/add-lecture.mts graphs-101 path/to/lecture.pdf
// A lecturer's own course gets its lecture through the upload on the course page instead.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { db } from "@/core/db";
import { lectureFiles, readPdf, storeSlides } from "@/core/lecture";

const [courseId, path] = process.argv.slice(2);
if (!courseId || !path) {
  console.error("usage: npx tsx scripts/add-lecture.mts <courseId> <file.pdf>");
  process.exit(1);
}
if (!db().prepare("SELECT 1 FROM courses WHERE id = ?").get(courseId)) {
  console.error(`There is no course "${courseId}".`);
  process.exit(1);
}
const pages = await readPdf(new Uint8Array(readFileSync(path)));
storeSlides(courseId, basename(path).replace(/\.pdf$/i, ""), pages);
console.log(lectureFiles(courseId));
