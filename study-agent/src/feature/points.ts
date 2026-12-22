// Study points. Most come from passing a short check, so pressing Done alone does not earn much.
import { courseData } from "../adapters/courses";
import { QUIZZES } from "../adapters/quizzes";
import { addDays, weekday } from "./dates";
import { openTopics, topicKey } from "./mastery";
import type { Block, State } from "./types";

export const POINTS = { session: 10, pass: 20, streak: 5, skip: 50 };
export const PASS_MARK = 2; // of 3 questions

/** The topic to check next: not passed yet and not already tried today. */
export const nextTopic = (state: State, course: string, today: string) =>
  openTopics(course, state.passed).find((t) => QUIZZES[t] && state.tried[topicKey(course, t)] !== today);

/** Adds session points. Planned days in a row build a streak; days off do not break it. */
export function awardSession(state: State, today: string) {
  let earned = POINTS.session;
  const { streak } = state;
  if (streak.last !== today) {
    let day = streak.last ? addDays(streak.last, 1) : today;
    while (day < today && state.prefs.offWeekdays.includes(weekday(day))) day = addDays(day, 1);
    streak.days = streak.last && day === today ? streak.days + 1 : 1;
    streak.last = today;
    if (streak.days > 1) earned += POINTS.streak;
  }
  state.points += earned;
  return earned;
}

/** Marks a check. Each topic gets one try a day and pays out once. */
export function gradeQuiz(state: State, course: string, topic: string, answers: unknown, today: string): string {
  const key = topicKey(course, topic);
  const questions = courseData(course)?.weak.includes(topic) ? QUIZZES[topic] : undefined;
  if (!questions) return "I don't have a check for that topic yet.";
  if (state.passed.includes(key)) return `You already passed ${topic}.`;
  if (state.tried[key] === today) return `You tried ${topic} today. It comes back tomorrow.`;
  const picked = Array.isArray(answers) ? answers : [];
  if (questions.some((_, i) => !Number.isInteger(picked[i]))) return "Answer all three questions first.";
  state.tried[key] = today;
  const score = questions.filter((q, i) => picked[i] === q.answer).length;
  if (score < PASS_MARK) return `${score} of ${questions.length} on ${topic}. No problem: it stays in your plan, and you can retry tomorrow.`;
  state.passed.push(key);
  state.points += POINTS.pass;
  const left = openTopics(course, state.passed).length;
  return `${score} of ${questions.length}. +${POINTS.pass} points. ${left ? `${topic} is done, so I cut your ${course} study time.` : `${course} is mastered. No more studying for it, the time is yours.`}`;
}

/** Trades points to drop one session for good, in a class where a topic has been passed. */
export function buySkip(state: State, block: Block) {
  const unlocked = courseData(block.course)?.weak.some((t) => state.passed.includes(topicKey(block.course, t)));
  if (!unlocked) return "Pass a check in this class first, then you can spend points to skip.";
  if (state.points < POINTS.skip) return `Skipping costs ${POINTS.skip} points. You have ${state.points}.`;
  state.points -= POINTS.skip;
  state.done.push({ ...block, status: "done", bought: true });
  state.pinned = state.pinned.filter((b) => b.id !== block.id);
  return `Skipped for ${POINTS.skip} points. That session is gone for good.`;
}
