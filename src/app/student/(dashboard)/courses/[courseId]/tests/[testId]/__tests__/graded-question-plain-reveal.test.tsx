// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { Grade } from "src/lib/grade-service";
import type {
  FreeTextQuestion,
  ImageAnswerQuestion,
} from "src/lib/question-service";
import { TestStatus } from "src/lib/test-status-service";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GradedQuestion } from "../graded-question";

// Same convention as diff-viewer.test.tsx / page-answer-reveal-mode.test.tsx:
// assert the diff library's props, never its DOM — react-diff-viewer-continued
// computes its diff asynchronously, so unmocked DOM assertions are unreliable.
const { diffProps } = vi.hoisted(() => ({ diffProps: vi.fn() }));

vi.mock("react-diff-viewer-continued", () => ({
  default: (props: { oldValue: string; newValue: string }) => {
    diffProps(props);
    return null;
  },
}));

// Isolates the `not.toHaveBeenCalled()` assertions below from each other —
// without this, one test's call count leaks into the next test's check.
beforeEach(() => {
  diffProps.mockClear();
});

const freeTextQuestion: FreeTextQuestion = {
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

const gradeWithoutSolution: Grade = {
  id: "g-1",
  testId: "test-1",
  questionId: "q-1",
  studentId: "student-1",
  score: 80,
  feedback: "",
  solution: null,
  gradedAt: new Date("2026-01-02"),
};

const imageQuestion: ImageAnswerQuestion = {
  id: "q-2",
  testId: "test-1",
  title: "Upload your work",
  content: "Upload your work.",
  order: 2,
  createdAt: new Date("2026-01-01"),
  weight: 1,
  media: [],
  type: "image_answer",
};

const SOLUTION_ON_IMAGE_QUESTION =
  "Solution text that should never appear on an image question.";

// Simulates the pre-existing, out-of-scope bug where the admin grading UI
// lets a teacher set grade.solution on an image_answer question.
const gradeWithSolutionOnImageQuestion: Grade = {
  id: "g-2",
  testId: "test-1",
  questionId: "q-2",
  studentId: "student-1",
  score: 80,
  feedback: "",
  solution: SOLUTION_ON_IMAGE_QUESTION,
  gradedAt: new Date("2026-01-02"),
};

describe("GradedQuestion — plain-mode correct-answer panel", () => {
  it("falls back to the question's referenceAnswer when no grade.solution exists, and never shows on a non-free-text question (D34, free_text guard)", () => {
    // Given a free_text question graded with no solution
    const { container: fallbackContainer } = render(
      <GradedQuestion
        question={freeTextQuestion}
        studentAnswer={{ type: "free_text", text: "student's own answer" }}
        grade={gradeWithoutSolution}
        isMC={false}
        options={[]}
        mode="plain"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );
    // Then the authored referenceAnswer is shown as the correct answer
    expect(
      within(fallbackContainer).queryByText("The authored model answer."),
    ).not.toBeNull();

    // Given an image_answer question carrying a teacher-written grade.solution
    const { container: imageContainer } = render(
      <GradedQuestion
        question={imageQuestion}
        studentAnswer={{ type: "image", mediaKeys: [] }}
        grade={gradeWithSolutionOnImageQuestion}
        isMC={false}
        options={[]}
        mode="plain"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );
    // Then the new plain panel must not paint a bogus text block over the
    // annotation display — gated on question.type, never !isMC.
    expect(within(imageContainer).queryByText("Correct answer")).toBeNull();
    expect(
      within(imageContainer).queryByText(SOLUTION_ON_IMAGE_QUESTION),
    ).toBeNull();
  });

  it("diff mode: compares against the question's model answer, titled 'Your answer' and 'Correct answer', when grade.solution is absent", () => {
    // Given a free_text question with an authored referenceAnswer, graded
    // with no solution, rendered directly in diff mode
    render(
      <GradedQuestion
        question={freeTextQuestion}
        studentAnswer={{ type: "free_text", text: "student's diff attempt" }}
        grade={gradeWithoutSolution}
        isMC={false}
        options={[]}
        mode="diff"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );
    // Then the diff is built from the model answer, titled 'Your answer' and 'Correct answer'
    expect(diffProps).toHaveBeenCalledWith(
      expect.objectContaining({
        oldValue: "student's diff attempt",
        newValue: "The authored model answer.",
        leftTitle: "Your answer",
        rightTitle: "Correct answer",
      }),
    );
    // And no separate heading sits above the diff
    expect(screen.queryByText("Diff Comparison")).toBeNull();
  });
});

describe("GradedQuestion — plain comparison", () => {
  it("puts the student's answer and the grader's solution side by side under 'Your answer' and 'Correct answer', the solution winning over the model answer", () => {
    // Given a graded written answer with both a grader solution and a model answer
    render(
      <GradedQuestion
        question={freeTextQuestion}
        studentAnswer={{ type: "free_text", text: "student's own answer" }}
        grade={{ ...gradeWithoutSolution, solution: "The grader's solution." }}
        isMC={false}
        options={[]}
        mode="plain"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );

    // Then both answers sit in one labelled comparison
    const comparison = screen.getByRole("group", {
      name: "Your answer and the correct answer",
    });
    const yours = within(comparison).getByText("Your answer").parentElement;
    const correct =
      within(comparison).getByText("Correct answer").parentElement;
    expect(yours).toHaveTextContent("student's own answer");
    // And the correct side shows the grader's solution, not the model answer
    expect(correct).toHaveTextContent("The grader's solution.");
    expect(correct).not.toHaveTextContent("The authored model answer.");
  });
});

describe("GradedQuestion — graded row with no student answer", () => {
  it("shows no correct answer in plain mode, even with the gate open and a model answer", () => {
    // Given a stored grade for a written question the student left blank
    render(
      <GradedQuestion
        question={freeTextQuestion}
        studentAnswer={undefined}
        grade={{ ...gradeWithoutSolution, solution: "The grader's solution." }}
        isMC={false}
        options={[]}
        mode="plain"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );

    // Then neither the solution nor the model answer is shown
    expect(screen.queryByText("Correct answer")).toBeNull();
    expect(screen.queryByText("The grader's solution.")).toBeNull();
    expect(screen.queryByText("The authored model answer.")).toBeNull();
  });
});

describe("GradedQuestion — full-marks card", () => {
  it("folds only the question, so the referenceAnswer fallback is visible without opening anything", () => {
    // Given a free_text question scored 100 — the AI grader omits grade.solution
    // on a perfect score, so the fallback to referenceAnswer is what plain mode
    // has to show.
    const { container } = render(
      <GradedQuestion
        question={freeTextQuestion}
        studentAnswer={{ type: "free_text", text: "student's own answer" }}
        grade={{ ...gradeWithoutSolution, score: 100 }}
        isMC={false}
        options={[]}
        mode="plain"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );

    // Then the question is folded
    expect(
      within(container).getByRole("button", { name: "Show question" }),
    ).toHaveAttribute("aria-expanded", "false");
    // And the correct answer is already in the DOM
    expect(within(container).queryByText("Correct answer")).not.toBeNull();
    expect(
      within(container).queryByText("The authored model answer."),
    ).not.toBeNull();
  });

  it("keeps the student's own answer visible in diff mode when there is no solution to diff", () => {
    // Given a free_text question scored 100 in diff mode with no grade.solution
    const { container } = render(
      <GradedQuestion
        question={{ ...freeTextQuestion, referenceAnswer: undefined }}
        studentAnswer={{ type: "free_text", text: "student's own answer" }}
        grade={{ ...gradeWithoutSolution, score: 100 }}
        isMC={false}
        options={[]}
        mode="diff"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );

    // Then the "Your answer" block is shown, not hidden behind a fold
    expect(within(container).queryByText("Your answer")).not.toBeNull();
    expect(
      within(container).queryByText("student's own answer"),
    ).not.toBeNull();
  });
});

describe("GradedQuestion — image_answer diff guard (D36)", () => {
  it("shows the student's own photos, not an empty diff comparison, when a teacher sets grade.solution on an image_answer question", () => {
    // Given an image_answer question with a teacher-written solution, in diff
    // mode — today's config for every pre-migration test (D7) and therefore
    // the common case this bug hits. `showDiff` leads with `!isMC`, which is
    // TRUE for image_answer, so it builds a comparison against the student's
    // (nonexistent) text instead of rendering their submitted photos.
    const { container } = render(
      <GradedQuestion
        question={imageQuestion}
        studentAnswer={{
          type: "image",
          mediaKeys: ["answers/student-1/p1.png"],
        }}
        grade={gradeWithSolutionOnImageQuestion}
        isMC={false}
        options={[]}
        mode="diff"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
        answerImages={[
          {
            key: "answers/student-1/p1.png",
            url: "https://files.example/p1.png",
          },
        ]}
      />,
    );

    // Then the student's own photo renders
    expect(within(container).getByRole("img")).toHaveAttribute(
      "src",
      "https://files.example/p1.png",
    );
    // And no comparison is built from the student's (nonexistent) answer text
    expect(diffProps).not.toHaveBeenCalled();
  });
});

describe("GradedQuestion — written answers in the code style", () => {
  it("shows the student's answer and the correct answer in the answer font, keeping indentation", () => {
    render(
      <GradedQuestion
        question={freeTextQuestion}
        studentAnswer={{ type: "free_text", text: "x = 1\n    y = 2" }}
        grade={{ ...gradeWithoutSolution, solution: "z = 3\n    w = 4" }}
        isMC={false}
        options={[]}
        mode="plain"
        correctAnswersVisible={true}
        testStatus={TestStatus.Graded}
      />,
    );

    const group = screen.getByRole("group", {
      name: "Your answer and the correct answer",
    });
    for (const text of [/x = 1/, /z = 3/]) {
      const block = within(group).getByText(text);
      expect(block.style.fontFamily).toContain("JetBrains Mono");
      expect(block).toHaveClass("whitespace-pre", "overflow-x-auto");
    }
  });
});
