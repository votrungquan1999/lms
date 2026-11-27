import type {
  FreeTextQuestion,
  MultiSelectQuestion,
  SingleSelectQuestion,
} from "src/lib/question-service";
import { describe, expect, it } from "vitest";
import { choiceKeyChanged } from "../question-edit.state";

const base = {
  testId: "t1",
  title: "Q",
  content: "C",
  order: 1,
  createdAt: new Date(),
  weight: 1,
  media: [],
};

const options = [
  { id: "a", text: "A", isCorrect: true },
  { id: "b", text: "B", isCorrect: false },
  { id: "c", text: "C", isCorrect: true },
];

const single: SingleSelectQuestion = {
  ...base,
  id: "q-single",
  type: "single_select",
  mcGradingStrategy: "all_or_nothing",
  options: options.slice(0, 2),
};

const multi: MultiSelectQuestion = {
  ...base,
  id: "q-multi",
  type: "multi_select",
  mcGradingStrategy: "all_or_nothing",
  options,
};

const written: FreeTextQuestion = {
  ...base,
  id: "q-written",
  type: "free_text",
};

/** The form values a multi_select question's editor holds for its grading rule. */
function formWith(strategy: string): FormData {
  const formData = new FormData();
  formData.set("mcGradingStrategy", strategy);
  return formData;
}

describe("choiceKeyChanged", () => {
  it("is true when the correct option moves to another option", () => {
    const moved = [
      { id: "a", text: "A", isCorrect: false },
      { id: "b", text: "B", isCorrect: true },
    ];

    expect(
      choiceKeyChanged(single, "single_select", moved, new FormData()),
    ).toBe(true);
  });

  it("is true when a correct option is added", () => {
    const added = [...options, { text: "D", isCorrect: true }];

    expect(
      choiceKeyChanged(
        multi,
        "multi_select",
        added,
        formWith("all_or_nothing"),
      ),
    ).toBe(true);
  });

  it("is true when a correct option is removed", () => {
    const removed = options.filter((o) => o.id !== "c");

    expect(
      choiceKeyChanged(
        multi,
        "multi_select",
        removed,
        formWith("all_or_nothing"),
      ),
    ).toBe(true);
  });

  it("is true when only the grading rule changes", () => {
    expect(
      choiceKeyChanged(multi, "multi_select", options, formWith("partial")),
    ).toBe(true);
  });

  it("is true when single choice becomes multiple choice with the same key", () => {
    expect(
      choiceKeyChanged(
        single,
        "multi_select",
        single.options,
        formWith("all_or_nothing"),
      ),
    ).toBe(true);
  });

  it("is false when only option text changes", () => {
    const retyped = options.map((o) => ({ ...o, text: `${o.text} edited` }));

    expect(
      choiceKeyChanged(
        multi,
        "multi_select",
        retyped,
        formWith("all_or_nothing"),
      ),
    ).toBe(false);
  });

  it("is false when the options are reordered", () => {
    const reordered = [options[2], options[0], options[1]];

    expect(
      choiceKeyChanged(
        multi,
        "multi_select",
        reordered,
        formWith("all_or_nothing"),
      ),
    ).toBe(false);
  });

  it("is false when a new incorrect option is added", () => {
    const added = [...options, { text: "D", isCorrect: false }];

    expect(
      choiceKeyChanged(
        multi,
        "multi_select",
        added,
        formWith("all_or_nothing"),
      ),
    ).toBe(false);
  });

  it("is false for a written question, even one switched to a choice type", () => {
    const rows = [
      { text: "A", isCorrect: true },
      { text: "B", isCorrect: false },
    ];

    expect(choiceKeyChanged(written, "free_text", [], new FormData())).toBe(
      false,
    );
    expect(
      choiceKeyChanged(written, "single_select", rows, new FormData()),
    ).toBe(false);
  });
});
