// @vitest-environment jsdom
import { render } from "@testing-library/react";
import type { Grade } from "src/lib/grade-service";
import type { FreeTextQuestion } from "src/lib/question-service";
import { TestStatus } from "src/lib/test-status-service";
import { setScreenWidth } from "src/tests/screen-width";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GradedQuestion } from "../graded-question";

// Asserts the diff library's props, never its DOM (it computes the diff asynchronously).
const { diffProps } = vi.hoisted(() => ({ diffProps: vi.fn() }));

vi.mock("react-diff-viewer-continued", () => ({
  default: (props: { splitView?: boolean }) => {
    diffProps(props);
    return null;
  },
}));

let restoreScreen: (() => void) | undefined;

beforeEach(() => {
  diffProps.mockClear();
});

afterEach(() => {
  restoreScreen?.();
  restoreScreen = undefined;
});

const question: FreeTextQuestion = {
  id: "q-1",
  testId: "test-1",
  title: "Explain something",
  content: "Explain something.",
  order: 1,
  createdAt: new Date("2026-01-01"),
  weight: 1,
  media: [],
  type: "free_text",
  referenceAnswer: "The authored model answer.",
};

const grade: Grade = {
  id: "g-1",
  testId: "test-1",
  questionId: "q-1",
  studentId: "student-1",
  score: 60,
  feedback: "",
  solution: "The grader's solution.",
  gradedAt: new Date("2026-01-02"),
};

/** Renders a written answer's graded card in diff style with correct answers visible. */
function renderDiffCard() {
  render(
    <GradedQuestion
      question={question}
      studentAnswer={{ type: "free_text", text: "the student's answer" }}
      grade={grade}
      isMC={false}
      options={[]}
      mode="diff"
      correctAnswersVisible
      testStatus={TestStatus.Graded}
    />,
  );
}

describe("Feature: a graded written answer in diff style", () => {
  it("shows one column on a phone", () => {
    // Given a phone-width screen (the test setup's default)
    // When the graded card renders in diff style
    renderDiffCard();

    // Then the diff is not split into two columns
    expect(diffProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ splitView: false }),
    );
  });

  it("shows two columns on a computer", () => {
    // Given a computer-width screen
    restoreScreen = setScreenWidth(1280);

    // When the graded card renders in diff style
    renderDiffCard();

    // Then the diff keeps its two columns
    expect(diffProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ splitView: true }),
    );
  });
});
