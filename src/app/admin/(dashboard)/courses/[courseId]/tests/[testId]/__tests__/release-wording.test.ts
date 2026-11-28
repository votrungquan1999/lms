import type { Test } from "src/lib/test-service";
import { describe, expect, it } from "vitest";
import {
  correctAnswersState,
  gradesBadge,
  gradesState,
} from "../(tabs)/release-wording";

// Midday in Vietnam, so the day reads the same in every zone.
const RELEASED_ON = new Date("2026-03-04T05:00:00Z");

const hidden: Test = {
  id: "t1",
  courseId: "c1",
  title: "Quiz",
  description: "",
  showCorrectAnswerAfterSubmit: false,
  showGradeAfterSubmit: false,
  timeLimitMinutes: null,
  isPractice: false,
  answerRevealMode: "plain",
  correctAnswersReleasedAt: null,
  gradesReleasedAt: null,
  createdAt: new Date(),
};

describe("gradesState", () => {
  it("offers a release while grades are neither shown on submit nor released", () => {
    expect(gradesState(hidden)).toEqual({
      text: "Not released",
      canRelease: true,
    });
  });

  it("shows the release date and offers nothing once released", () => {
    expect(gradesState({ ...hidden, gradesReleasedAt: RELEASED_ON })).toEqual({
      text: "Released 4 Mar 2026",
      canRelease: false,
    });
  });

  it("shows the release day in Vietnam time when the moment is still the previous evening in UTC", () => {
    expect(
      gradesState({
        ...hidden,
        gradesReleasedAt: new Date("2026-03-03T18:00:00Z"),
      }).text,
    ).toBe("Released 4 Mar 2026");
  });

  it("reads Shown on submit over a stored release date", () => {
    expect(
      gradesState({
        ...hidden,
        showGradeAfterSubmit: true,
        gradesReleasedAt: RELEASED_ON,
      }),
    ).toEqual({ text: "Shown on submit", canRelease: false });
  });

  it("uses the practice wording over every other flag", () => {
    expect(
      gradesState({
        ...hidden,
        isPractice: true,
        showGradeAfterSubmit: true,
        gradesReleasedAt: RELEASED_ON,
      }),
    ).toEqual({ text: "None on a practice test", canRelease: false });
  });
});

describe("correctAnswersState", () => {
  it("offers a release while the correct answers are neither shown on submit nor released", () => {
    expect(correctAnswersState(hidden)).toEqual({
      text: "Not released",
      canRelease: true,
    });
  });

  it("shows the release date and offers nothing once released", () => {
    expect(
      correctAnswersState({ ...hidden, correctAnswersReleasedAt: RELEASED_ON }),
    ).toEqual({ text: "Released 4 Mar 2026", canRelease: false });
  });

  it("reads Shown on submit over a stored release date", () => {
    expect(
      correctAnswersState({
        ...hidden,
        showCorrectAnswerAfterSubmit: true,
        correctAnswersReleasedAt: RELEASED_ON,
      }),
    ).toEqual({ text: "Shown on submit", canRelease: false });
  });

  it("uses the practice wording over every other flag", () => {
    expect(
      correctAnswersState({
        ...hidden,
        isPractice: true,
        showCorrectAnswerAfterSubmit: true,
        correctAnswersReleasedAt: RELEASED_ON,
      }),
    ).toEqual({ text: "Shown as the student answers", canRelease: false });
  });

  it("ignores the grades flags", () => {
    expect(
      correctAnswersState({
        ...hidden,
        showGradeAfterSubmit: true,
        gradesReleasedAt: RELEASED_ON,
      }),
    ).toEqual({ text: "Not released", canRelease: true });
  });
});

describe("gradesBadge", () => {
  it("follows the grades state without the date", () => {
    expect(gradesBadge(hidden)).toBe("Not released");
    expect(gradesBadge({ ...hidden, gradesReleasedAt: RELEASED_ON })).toBe(
      "Released",
    );
    expect(
      gradesBadge({
        ...hidden,
        showGradeAfterSubmit: true,
        gradesReleasedAt: RELEASED_ON,
      }),
    ).toBe("Shown on submit");
    expect(
      gradesBadge({
        ...hidden,
        isPractice: true,
        showGradeAfterSubmit: true,
        gradesReleasedAt: RELEASED_ON,
      }),
    ).toBe("Practice test");
  });
});
