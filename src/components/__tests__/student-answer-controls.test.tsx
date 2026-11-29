// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { McOption } from "src/lib/question-service";
import { describe, expect, it } from "vitest";
import {
  FreeTextAnswerControl,
  McAnswerControls,
} from "../student-answer-controls.ui";
import type { StudentCardQuestion } from "../student-question-card.ui";

/** Two single-select questions on one page with no surrounding form, as the previews render them. */
function TwoQuestions() {
  const [first, setFirst] = useState<string[]>([]);
  const [second, setSecond] = useState<string[]>([]);
  return (
    <>
      <McAnswerControls
        questionId="q1"
        type="single_select"
        options={[
          { id: "q1-a", text: "Paris" },
          { id: "q1-b", text: "Rome" },
        ]}
        selectedIds={first}
        onChange={setFirst}
      />
      <McAnswerControls
        questionId="q2"
        type="single_select"
        options={[
          { id: "q2-a", text: "Cat" },
          { id: "q2-b", text: "Dog" },
        ]}
        selectedIds={second}
        onChange={setSecond}
      />
    </>
  );
}

describe("Feature: answer controls for several questions on one page", () => {
  it("keeps a pick on one question when another question is answered", async () => {
    const user = userEvent.setup();
    render(<TwoQuestions />);

    await user.click(screen.getByRole("radio", { name: "Paris" }));
    await user.click(screen.getByRole("radio", { name: "Dog" }));

    expect(screen.getByRole("radio", { name: "Paris" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Dog" })).toBeChecked();
  });
});

describe("Feature: a student's answer controls never take the answer key", () => {
  it("refuses, at compile time, options that carry isCorrect", () => {
    const keyed: McOption[] = [{ id: "a", text: "Paris", isCorrect: true }];

    render(
      <McAnswerControls
        questionId="q1"
        type="single_select"
        // @ts-expect-error the answer key must not reach a student's browser
        options={keyed}
        selectedIds={[]}
        onChange={() => {}}
      />,
    );
    const card: Pick<StudentCardQuestion, "options"> = {
      // @ts-expect-error a student card's options carry no answer key
      options: keyed,
    };

    expect(card.options).toHaveLength(1);
  });
});

describe("Feature: the written answer box is a code box", () => {
  it("asks for the JetBrains Mono family, with no ligatures", () => {
    render(<FreeTextAnswerControl defaultValue="" />);

    const box = screen.getByRole("textbox");
    expect(box.style.fontFamily).toContain("JetBrains Mono");
    expect(box).toHaveClass("[font-variant-ligatures:none]");
  });

  it("turns off spellcheck, autocorrect and capitalisation so code stays as typed", () => {
    render(<FreeTextAnswerControl defaultValue="" />);

    const box = screen.getByRole("textbox");
    expect(box).toHaveAttribute("spellcheck", "false");
    expect(box).toHaveAttribute("autocapitalize", "off");
    expect(box).toHaveAttribute("autocorrect", "off");
    expect(box).toHaveAttribute("autocomplete", "off");
  });

  it("inserts four spaces at the caret on Tab and keeps focus in the box", async () => {
    const user = userEvent.setup();
    render(<FreeTextAnswerControl defaultValue="" />);
    const box = screen.getByRole("textbox");

    await user.type(box, "if x:{Enter}{Tab}return 1");

    expect(box).toHaveValue("if x:\n    return 1");
    expect(box).toHaveFocus();
  });

  it("leaves the box on the Tab after Escape, without inserting spaces", async () => {
    const user = userEvent.setup();
    render(
      <>
        <FreeTextAnswerControl defaultValue="" />
        <button type="button">Submit answer</button>
      </>,
    );
    const box = screen.getByRole("textbox");

    await user.type(box, "a{Escape}{Tab}");

    expect(box).toHaveValue("a");
    expect(screen.getByRole("button", { name: "Submit answer" })).toHaveFocus();
  });

  it("indents again once another key is typed after Escape", async () => {
    const user = userEvent.setup();
    render(<FreeTextAnswerControl defaultValue="" />);
    const box = screen.getByRole("textbox");

    await user.type(box, "a{Escape}b{Tab}");

    expect(box).toHaveValue("ab    ");
  });

  it("indents every selected line on Tab and keeps them selected", async () => {
    const user = userEvent.setup();
    render(<FreeTextAnswerControl defaultValue={"one\ntwo\nthree"} />);
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(2, 9);

    await user.keyboard("{Tab}");

    expect(box).toHaveValue("    one\n    two\n    three");
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe(
      "e\n    two\n    t",
    );
  });

  it("removes one indent from each selected line on Shift+Tab, only as much as is there", async () => {
    const user = userEvent.setup();
    render(
      <FreeTextAnswerControl defaultValue={"        deep\n  shallow\nnone"} />,
    );
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(0, box.value.length);

    await user.keyboard("{Shift>}{Tab}{/Shift}");

    expect(box).toHaveValue("    deep\nshallow\nnone");
    expect(box).toHaveFocus();
  });

  it("keeps every outdented line selected on Shift+Tab, and a second Shift+Tab still works", async () => {
    const user = userEvent.setup();
    render(<FreeTextAnswerControl defaultValue={"        a\n        b"} />);
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    box.focus();
    box.setSelectionRange(0, box.value.length);

    await user.keyboard("{Shift>}{Tab}{/Shift}");

    expect(box).toHaveValue("    a\n    b");
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe(
      "    a\n    b",
    );

    await user.keyboard("{Shift>}{Tab}{/Shift}");

    expect(box).toHaveValue("a\nb");
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe("a\nb");
  });

  it("moves focus backwards on Shift+Tab after Escape", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Edit answer</button>
        <FreeTextAnswerControl defaultValue="    x" />
      </>,
    );
    screen.getByRole("textbox").focus();

    await user.keyboard("{Escape}{Shift>}{Tab}{/Shift}");

    expect(screen.getByRole("textbox")).toHaveValue("    x");
    expect(screen.getByRole("button", { name: "Edit answer" })).toHaveFocus();
  });

  it("describes how to leave the box to screen readers", () => {
    render(<FreeTextAnswerControl defaultValue="" />);

    expect(screen.getByRole("textbox")).toHaveAccessibleDescription(
      "Press Escape, then Tab, to leave the box",
    );
  });

  it("reports an indent to a controlled owner through onChange", async () => {
    const user = userEvent.setup();
    function Owner() {
      const [text, setText] = useState("");
      return <FreeTextAnswerControl value={text} onChange={setText} />;
    }
    render(<Owner />);
    const box = screen.getByRole("textbox");

    await user.type(box, "x{Tab}y");

    expect(box).toHaveValue("x    y");
  });

  it("leaves Tab alone while text is being composed", () => {
    render(<FreeTextAnswerControl defaultValue="ab" />);
    const box = screen.getByRole("textbox");

    // fireEvent returns false when the handler called preventDefault.
    const untouched = fireEvent.keyDown(box, { key: "Tab", isComposing: true });

    expect(untouched).toBe(true);
    expect(box).toHaveValue("ab");
  });
});
