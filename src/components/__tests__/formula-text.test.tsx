// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { ReadOnlyOptions } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/read-only-options.ui";
import { TeacherStrip } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/teacher-strip.ui";
import { ModelAnswerFold } from "src/app/admin/(dashboard)/grading/page-body/answer-pane.ui";
import { QuestionPickerUi } from "src/app/admin/(dashboard)/grading/page-body/question-picker.ui";
import { PoolTeacherStrip } from "src/app/admin/(dashboard)/pools/[poolId]/pool-teacher-strip.ui";
import { ExplanationBox } from "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/explanation-box";
import { GradedQuestion } from "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/graded-question";
import {
  choiceReveal,
  writtenReveal,
} from "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/practice-reveal";
import { ScoreCard } from "src/app/student/(dashboard)/courses/[courseId]/tests/[testId]/score-card";
import { FormulaText } from "src/components/formula-text";
import { McAnswerChips } from "src/components/mc-answer-chips";
import { McAnswerControls } from "src/components/student-answer-controls.ui";
import { StudentQuestionCard } from "src/components/student-question-card.ui";
import type { Grade } from "src/lib/grade-service";
import type {
  FreeTextQuestion,
  McOption,
  Question,
} from "src/lib/question-service";
import { TestStatus } from "src/lib/test-status-service";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
  unstable_rethrow: vi.fn(),
}));
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/question-edit.state",
  () => ({
    QuestionEditButton: () => null,
    DeleteQuestionButton: () => null,
    AddMissingPartButton: () => null,
    MissingPartTone: { Destructive: "destructive" },
  }),
);

/** The LaTeX of every formula shown, read from the copy screen readers get. */
function formulasIn(node: React.ReactNode): string[] {
  const { container } = render(node);
  return [...container.querySelectorAll("math annotation")].map(
    (annotation) => annotation.textContent ?? "",
  );
}

describe("FormulaText", () => {
  it("shows the formula and keeps the words around it exactly as typed", () => {
    const { container } = render(
      <p>
        <FormulaText>
          {"Chọn *một*  số $x^2$, giá $5\n  <b>hết</b>"}
        </FormulaText>
      </p>,
    );

    container.querySelector(".katex")?.replaceWith("[formula]");
    expect(container.textContent).toBe(
      "Chọn *một*  số [formula], giá $5\n  <b>hết</b>",
    );
  });

  it("shows the typed text of a broken formula", () => {
    const { container } = render(<FormulaText>{"$\\frac{1}{$ m"}</FormulaText>);

    expect(container).toHaveTextContent("\\frac{1}{ m");
  });

  it("never lets a formula add a link or a tag to the page", () => {
    const { container } = render(
      <FormulaText>
        {"$\\href{javascript:alert(1)}{x}$ $\\text{<img src=x>}$"}
      </FormulaText>,
    );

    expect(container.querySelector("a, img")).toBeNull();
  });
});

const OPTIONS: McOption[] = [
  { id: "a", text: "$x_a$", isCorrect: true },
  { id: "b", text: "$x_b$", isCorrect: false },
];

const COMMON = {
  id: "q1",
  testId: "t1",
  order: 1,
  title: "Tính $t$",
  content: "$c$",
  media: [],
  weight: 1,
  explanation: "Vì $e$",
};
const CHOICE = {
  ...COMMON,
  type: "single_select",
  options: OPTIONS,
} as unknown as Extract<Question, { type: "single_select" }>;
const WRITTEN = {
  ...COMMON,
  type: "free_text",
  referenceAnswer: "Đáp số $r$",
} as unknown as FreeTextQuestion;
const GRADE = { score: 50, feedback: "Xem lại $f$" } as unknown as Grade;

describe("every place that shows a teacher's words shows their formulas", () => {
  it("in a question card: title and content", () => {
    expect(formulasIn(<StudentQuestionCard question={CHOICE} />)).toEqual([
      "t",
      "c",
    ]);
  });

  it("in the choices a student picks from", () => {
    expect(
      formulasIn(
        <McAnswerControls
          questionId="q1"
          type="single_select"
          options={[
            { id: "a", text: "$x_a$" },
            { id: "b", text: "$x_b$" },
          ]}
          selectedIds={[]}
          onChange={() => {}}
        />,
      ),
    ).toEqual(["x_a", "x_b"]);
  });

  it("in the chips of picked choices", () => {
    expect(
      formulasIn(
        <McAnswerChips
          selectedIds={["b"]}
          options={OPTIONS}
          colorPicks
          showMissedCorrect
        />,
      ),
      // The pick comes first, the missed correct option after it.
    ).toEqual(["x_b", "x_a"]);
  });

  it("in a practice question's marked choices and explanation", () => {
    expect(
      formulasIn(
        choiceReveal({ question: CHOICE, selectedIds: ["a"], attempt: 1 }),
      ),
    ).toEqual(["x_a", "x_b", "e"]);
  });

  it("in a practice question's model answer and explanation", () => {
    expect(
      formulasIn(
        writtenReveal({
          question: WRITTEN,
          studentText: "",
          mode: "plain",
          attempt: 1,
        }),
      ),
    ).toEqual(["r", "e"]);
  });

  it("in the explanation box", () => {
    expect(formulasIn(<ExplanationBox text="Vì $e$" />)).toEqual(["e"]);
  });

  it("in a graded question: title, content, feedback, explanation, correct answer", () => {
    expect(
      formulasIn(
        <GradedQuestion
          question={WRITTEN}
          studentAnswer={
            { type: "free_text", text: "$typed by student$" } as never
          }
          grade={GRADE}
          isMC={false}
          options={[]}
          mode="plain"
          correctAnswersVisible
          testStatus={TestStatus.Graded}
        />,
      ),
    ).toEqual(["t", "c", "f", "e", "r"]);
  });

  it("in the teacher's comment on the whole test", () => {
    expect(
      formulasIn(
        <ScoreCard
          summary={{ byType: [], partial: 0, wrong: 0 } as never}
          feedback="Ôn lại $w$"
          correctAnswersHeld={false}
        />,
      ),
    ).toEqual(["w"]);
  });

  it("in the teacher's list of choices", () => {
    expect(
      formulasIn(<ReadOnlyOptions options={OPTIONS} multiple={false} />),
    ).toEqual(["x_a", "x_b"]);
  });

  it.each([
    ["choice", CHOICE, ["x_a", "e"]],
    ["written", WRITTEN, ["r", "e"]],
  ])("in the teacher strips under a %s question", (_, question, expected) => {
    expect(
      formulasIn(
        <TeacherStrip
          question={question as Question}
          storedQuestion={question as Question}
          courseId="c1"
          answeredCount={0}
          handedInCount={0}
          isPractice={false}
        />,
      ),
    ).toEqual(expected);
    expect(
      formulasIn(<PoolTeacherStrip question={question as never} />),
    ).toEqual(expected);
  });

  it("in the model answer beside a student's answer", () => {
    expect(formulasIn(<ModelAnswerFold text="Đáp số $r$" />)).toEqual(["r"]);
  });

  it("in the grading page's question picker", () => {
    expect(
      formulasIn(
        <QuestionPickerUi
          currentLabel="Q1 Tính $t$"
          currentId="q1"
          items={[]}
        />,
      ),
    ).toEqual(["t"]);
  });
});
