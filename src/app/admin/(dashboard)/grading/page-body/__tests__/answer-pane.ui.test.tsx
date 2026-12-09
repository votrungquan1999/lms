// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { Question } from "src/lib/question-service";
import { describe, expect, it } from "vitest";
import { AnswerPane } from "../answer-pane";
import { FreeTextAnswerBlock } from "../answer-pane.ui";

describe("FreeTextAnswerBlock line count", () => {
  it("counts a trailing newline as the end of the last line, not an extra line", () => {
    render(<FreeTextAnswerBlock text={"first\nsecond\n"} />);

    expect(screen.getByTestId("answer-line-count")).toHaveTextContent(
      "2 lines",
    );
  });

  it("reads a single line as '1 line'", () => {
    render(<FreeTextAnswerBlock text={"only\n"} />);

    expect(screen.getByTestId("answer-line-count")).toHaveTextContent("1 line");
  });
});

describe("AnswerPane with no answer", () => {
  const question = {
    id: "q1",
    type: "free_text",
    title: "Q1",
    content: "Explain it",
    media: [],
  } as unknown as Question;

  function renderPane(isPractice: boolean, handedIn = true) {
    render(
      <AnswerPane
        studentName="Ann"
        question={question}
        answer={undefined}
        photos={[]}
        annotations={[]}
        correctAnswersVisible={false}
        isPractice={isPractice}
        handedIn={handedIn}
        marksEditable={false}
      />,
    );
  }

  it("says 'Left blank' on a practice test", () => {
    renderPane(true);

    expect(screen.getByText("Left blank")).toBeInTheDocument();
  });

  it("shows no blank line on a practice test the student is still writing", () => {
    renderPane(true, false);

    expect(screen.queryByText("Left blank")).toBeNull();
  });

  it("shows no blank line on a graded test, where the grade panel says so", () => {
    renderPane(false);

    expect(screen.queryByText("Left blank")).toBeNull();
  });
});
