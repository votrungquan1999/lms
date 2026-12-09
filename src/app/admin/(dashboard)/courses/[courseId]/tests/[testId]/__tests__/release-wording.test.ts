import type { Test } from "src/lib/test-service";
import { describe, expect, it } from "vitest";
import {
  correctAnswersState,
  gradesState,
  releaseControl,
} from "../(tabs)/release-wording";

// Midday in Vietnam, so the day reads the same in every zone.
const RELEASED_ON = new Date("2026-03-04T05:00:00Z");

const NO_RELEASES = { releasedTo: 0, fullyGraded: 0 };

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
    expect(gradesState(hidden, NO_RELEASES)).toEqual({
      text: "Not released",
      canRelease: true,
    });
  });

  it("shows the release date and offers nothing once released", () => {
    expect(
      gradesState({ ...hidden, gradesReleasedAt: RELEASED_ON }, NO_RELEASES),
    ).toEqual({
      text: "Released 4 Mar 2026",
      canRelease: false,
    });
  });

  it("shows the release day in Vietnam time when the moment is still the previous evening in UTC", () => {
    expect(
      gradesState(
        { ...hidden, gradesReleasedAt: new Date("2026-03-03T18:00:00Z") },
        NO_RELEASES,
      ).text,
    ).toBe("Released 4 Mar 2026");
  });

  it("reads Shown on submit over a stored release date", () => {
    expect(
      gradesState(
        {
          ...hidden,
          showGradeAfterSubmit: true,
          gradesReleasedAt: RELEASED_ON,
        },
        NO_RELEASES,
      ),
    ).toEqual({ text: "Shown on submit", canRelease: false });
  });

  it("uses the practice wording over every other flag", () => {
    expect(
      gradesState(
        {
          ...hidden,
          isPractice: true,
          showGradeAfterSubmit: true,
          gradesReleasedAt: RELEASED_ON,
        },
        { releasedTo: 1, fullyGraded: 2 },
      ),
    ).toEqual({ text: "None on a practice test", canRelease: false });
  });
});

describe("gradesState after per-student releases", () => {
  it("reads Released to x of N and still offers a release", () => {
    expect(gradesState(hidden, { releasedTo: 1, fullyGraded: 2 })).toEqual({
      text: "Released to 1 of 2 graded students",
      canRelease: true,
    });
  });

  it("lets Shown on submit and a whole-test release win over a per-student release", () => {
    expect(
      gradesState(
        { ...hidden, showGradeAfterSubmit: true },
        { releasedTo: 1, fullyGraded: 2 },
      ),
    ).toEqual({ text: "Shown on submit", canRelease: false });
    expect(
      gradesState(
        { ...hidden, gradesReleasedAt: RELEASED_ON },
        { releasedTo: 1, fullyGraded: 2 },
      ),
    ).toEqual({ text: "Released 4 Mar 2026", canRelease: false });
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

describe("releaseControl", () => {
  it("offers the correct answers alone once the whole test's grades are released", () => {
    expect(
      releaseControl({ ...hidden, gradesReleasedAt: RELEASED_ON }, NO_RELEASES),
    ).toBe("correctAnswers");
  });

  it("offers the grades while some or none are released, and the correct answers when only they are left", () => {
    expect(releaseControl(hidden, NO_RELEASES)).toBe("grades");
    expect(releaseControl(hidden, { releasedTo: 1, fullyGraded: 2 })).toBe(
      "grades",
    );
    expect(
      releaseControl({ ...hidden, showGradeAfterSubmit: true }, NO_RELEASES),
    ).toBe("correctAnswers");
    expect(
      releaseControl(
        { ...hidden, showCorrectAnswerAfterSubmit: true },
        NO_RELEASES,
      ),
    ).toBe("grades");
  });

  it("offers nothing once everything is out and on a practice test", () => {
    expect(
      releaseControl(
        {
          ...hidden,
          gradesReleasedAt: RELEASED_ON,
          correctAnswersReleasedAt: RELEASED_ON,
        },
        NO_RELEASES,
      ),
    ).toBeNull();
    expect(
      releaseControl(
        {
          ...hidden,
          showGradeAfterSubmit: true,
          showCorrectAnswerAfterSubmit: true,
        },
        NO_RELEASES,
      ),
    ).toBeNull();
    expect(
      releaseControl(
        {
          ...hidden,
          showGradeAfterSubmit: true,
          correctAnswersReleasedAt: RELEASED_ON,
        },
        NO_RELEASES,
      ),
    ).toBeNull();
    expect(
      releaseControl({ ...hidden, isPractice: true }, NO_RELEASES),
    ).toBeNull();
  });
});
