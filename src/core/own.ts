import { createCourse, dropCourse, publishCourse, userByLearner } from "./accounts";
import { Refused, step, type Via } from "./base";
import { addLecture, proposeConcepts } from "./lecture";

// A student's own material. The student hands a file to their assistant, the assistant passes on its text
// page by page, and the same reading and the same checks a lecturer's upload gets turn it into exercises.
// The one difference: nobody reviewed the result, and every exercise from it says so.

/** Makes a private course from the text of a student's own file, ready to practice. */
export function practiceOwnMaterial(via: Via, learnerCode: string, title: string, pages: string[]) {
  return step(via, "own_material", { learner: learnerCode, input: { title, pages: pages.length } }, async () => {
    const user = userByLearner(learnerCode);
    if (!user) throw new Refused("Your own material is kept with your account, so it is still there next time. Sign in on the website, then tell me the code from your dashboard.");
    const text = pages.map((x) => x.replace(/\u0000/g, "").trim());
    const made = await createCourse(via, user.id, title, true);
    try {
      const file = await addLecture(via, user.id, made.courseId, title, text);
      const read = await proposeConcepts(via, user.id, made.courseId, file.file);
      await publishCourse(via, user.id, made.courseId);
      return {
        courseId: made.courseId,
        title: made.title,
        /** How much of the file was read. A long file is read from the start. */
        read: read.read,
        exercises: read.added,
        leftOut: read.dropped.length,
        reviewedByLecturer: false,
        next: "Call next_exercise with this courseId. Tell the student how many pages were read, and that no lecturer has reviewed these exercises.",
      };
    } catch (e) {
      // Nothing half-made is left behind.
      await dropCourse(via, user.id, made.courseId);
      throw e;
    }
  });
}
