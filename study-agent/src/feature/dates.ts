const pad = (n: number) => String(n).padStart(2, "0");

export const toDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const isDate = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDate(parseDate(s)) === s;

export const addDays = (date: string, n: number) => {
  const d = parseDate(date);
  d.setDate(d.getDate() + n);
  return toDate(d);
};

export const daysBetween = (a: string, b: string) =>
  Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);

export const weekday = (date: string) => parseDate(date).getDay();

/** "HH:MM" to minutes; undefined when invalid. */
export const parseTime = (s: unknown) => {
  const m = typeof s === "string" ? /^(\d{1,2}):(\d{2})$/.exec(s) : null;
  if (!m || +m[1] > 24 || +m[2] > 59) return undefined;
  return Math.min(+m[1] * 60 + +m[2], 1440);
};

export const clock = (min: number) => {
  const h = Math.floor(min / 60);
  return `${((h + 11) % 12) + 1}:${pad(min % 60)} ${h < 12 || h === 24 ? "AM" : "PM"}`;
};

export const dayLabel = (date: string) =>
  parseDate(date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
