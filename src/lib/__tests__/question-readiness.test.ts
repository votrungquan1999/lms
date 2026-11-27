import {
  QuestionReadiness,
  questionReadiness,
  summarizeReadiness,
} from "src/lib/question-readiness";
import type { Question } from "src/lib/question-service";
import { describe, expect, it } from "vitest";

/** A single-choice question; each case overrides what it is about. */
function choiceQuestion(overrides: Record<string, unknown> = {}): Question {
  return {
    id: "q",
    testId: "t",
    title: "Pick",
    content: "",
    order: 1,
    createdAt: new Date(),
    weight: 1,
    media: [],
    type: "single_select",
    options: [
      { id: "a", text: "Yes", isCorrect: true },
      { id: "b", text: "No", isCorrect: false },
    ],
    mcGradingStrategy: "all_or_nothing",
    explanation: "Because.",
    ...overrides,
  } as Question;
}

/** A written question with a model answer and an explanation. */
function writtenQuestion(overrides: Record<string, unknown> = {}): Question {
  return {
    id: "q",
    testId: "t",
    title: "Explain",
    content: "",
    order: 1,
    createdAt: new Date(),
    weight: 1,
    media: [],
    type: "free_text",
    referenceAnswer: "A model answer.",
    explanation: "Because.",
    ...overrides,
  } as Question;
}

describe("questionReadiness", () => {
  it("says a choice question with fewer than two options needs answer options", () => {
    const question = choiceQuestion({
      options: [{ id: "a", text: "Only", isCorrect: true }],
    });

    expect(questionReadiness(question)).toBe(QuestionReadiness.NeedsOptions);
  });

  it("says a choice question with two options and none marked correct has no answer key", () => {
    const question = choiceQuestion({
      options: [
        { id: "a", text: "Yes", isCorrect: false },
        { id: "b", text: "No", isCorrect: false },
      ],
    });

    expect(questionReadiness(question)).toBe(QuestionReadiness.NoAnswerKey);
  });

  it("says a multiple-choice question with none of its options marked correct has no answer key", () => {
    const question = choiceQuestion({
      type: "multi_select",
      options: [
        { id: "a", text: "Yes", isCorrect: false },
        { id: "b", text: "No", isCorrect: false },
        { id: "c", text: "Maybe", isCorrect: false },
      ],
    });

    expect(questionReadiness(question)).toBe(QuestionReadiness.NoAnswerKey);
  });

  it("says a written question with a blank model answer has no answer key", () => {
    const question = writtenQuestion({ referenceAnswer: "   " });

    expect(questionReadiness(question)).toBe(QuestionReadiness.NoAnswerKey);
  });

  it("says a question with a key but a blank explanation has no explanation", () => {
    const question = choiceQuestion({ explanation: " " });

    expect(questionReadiness(question)).toBe(QuestionReadiness.NoExplanation);
  });

  it("says a written question with a model answer but no explanation has no explanation", () => {
    const question = writtenQuestion({ explanation: undefined });

    expect(questionReadiness(question)).toBe(QuestionReadiness.NoExplanation);
  });

  it("ranks a missing answer key above a missing explanation, and calls a photo question ready", () => {
    const keylessAndUnexplained = choiceQuestion({
      options: [
        { id: "a", text: "Yes", isCorrect: false },
        { id: "b", text: "No", isCorrect: false },
      ],
      explanation: undefined,
    });
    const photo: Question = {
      id: "q",
      testId: "t",
      title: "Photo",
      content: "",
      order: 1,
      createdAt: new Date(),
      weight: 1,
      media: [],
      type: "image_answer",
    };

    expect(questionReadiness(keylessAndUnexplained)).toBe(
      QuestionReadiness.NoAnswerKey,
    );
    expect(questionReadiness(photo)).toBe(QuestionReadiness.Ready);
    expect(questionReadiness(choiceQuestion())).toBe(QuestionReadiness.Ready);
  });
});

describe("summarizeReadiness", () => {
  it("counts each question once, with too-few-options questions under no answer key", () => {
    const questions = [
      choiceQuestion({ options: [{ id: "a", text: "Only", isCorrect: true }] }),
      writtenQuestion({ referenceAnswer: undefined }),
      choiceQuestion({ explanation: undefined }),
      choiceQuestion(),
      writtenQuestion(),
    ];

    expect(summarizeReadiness(questions)).toEqual({
      noAnswerKey: 2,
      noExplanation: 1,
      ready: 2,
    });
  });
});
