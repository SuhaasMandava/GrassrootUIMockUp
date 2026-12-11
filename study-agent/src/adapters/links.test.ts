import { afterEach, expect, it } from "vitest";
import { courseUrl } from "./links";

afterEach(() => { delete process.env.GRASSROOT_COURSE_URL; });

it("builds a course link and escapes the name", () => {
  expect(courseUrl("AP Stats & Probability")).toBe("https://grassroot.academy/library?search=AP%20Stats%20%26%20Probability");
});

it("uses the configured template", () => {
  process.env.GRASSROOT_COURSE_URL = "https://example.com/c/{course}/continue";
  expect(courseUrl("Bio")).toBe("https://example.com/c/Bio/continue");
});
