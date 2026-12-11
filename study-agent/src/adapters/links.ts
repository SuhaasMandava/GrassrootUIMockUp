// Where "Start now" and the Google Calendar links go. Swap this adapter when the feature joins Grassroot.
// GRASSROOT_COURSE_URL may contain {course}, which is replaced by the course name.
const DEFAULT = "https://grassroot.academy/library?search={course}";

export function courseUrl(course: string): string {
  const template = process.env.GRASSROOT_COURSE_URL || DEFAULT;
  return template.replace("{course}", encodeURIComponent(course.trim()));
}
