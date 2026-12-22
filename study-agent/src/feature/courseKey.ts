/** One name per class, whatever part of the test the title mentions. */
export const courseKey = (course: string) => course.toLowerCase().replace(/\s*\(.*\)\s*$/, "").trim();
