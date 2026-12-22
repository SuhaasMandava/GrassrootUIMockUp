// How much of a class's current unit the student has proven they know.
import { courseData } from "../adapters/courses";
import { courseKey } from "./courseKey";

export const topicKey = (course: string, topic: string) => `${courseKey(course)}|${topic}`;
export const openTopics = (course: string, passed: string[] = []) => (courseData(course)?.weak ?? []).filter((t) => !passed.includes(topicKey(course, t)));
/** 0 to 1. */
export function mastery(course: string, passed: string[] = []) {
  const all = courseData(course)?.weak.length ?? 0;
  return all ? 1 - openTopics(course, passed).length / all : 0;
}
