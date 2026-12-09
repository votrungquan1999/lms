import type { PoolQuestion } from "src/lib/pool-question-service";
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

/** A pool question; it has a pool instead of a test and no photo type. */
function poolQuestion(overrides: Record<string, unknown> = {}): PoolQuestion {
  return {
    id: "pq",
    poolId: "p",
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
  } as PoolQuestion;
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

describe("questionReadiness for a pool question", () => {
  it("judges a pool question by the same rules as a test question", () => {
    const oneOption = poolQuestion({
      options: [{ id: "a", text: "Only", isCorrect: true }],
    });
    const noKey = poolQuestion({
      options: [
        { id: "a", text: "Yes", isCorrect: false },
        { id: "b", text: "No", isCorrect: false },
      ],
    });
    const blankModelAnswer = poolQuestion({
      type: "free_text",
      referenceAnswer: "  ",
      explanation: "Because.",
    });
    const noExplanation = poolQuestion({ explanation: undefined });

    expect(questionReadiness(oneOption)).toBe(QuestionReadiness.NeedsOptions);
    expect(questionReadiness(noKey)).toBe(QuestionReadiness.NoAnswerKey);
    expect(questionReadiness(blankModelAnswer)).toBe(
      QuestionReadiness.NoAnswerKey,
    );
    expect(questionReadiness(noExplanation)).toBe(
      QuestionReadiness.NoExplanation,
    );
    expect(questionReadiness(poolQuestion())).toBe(QuestionReadiness.Ready);
  });

  it("counts pool questions in the legend summary", () => {
    const questions = [
      poolQuestion({ options: [{ id: "a", text: "Only", isCorrect: true }] }),
      poolQuestion({ explanation: undefined }),
      poolQuestion(),
    ];

    expect(summarizeReadiness(questions)).toEqual({
      noAnswerKey: 1,
      noAnswerKeyWritten: 0,
      noExplanation: 1,
      ready: 1,
    });
  });
});

describe("summarizeReadiness", () => {
  it("counts too-few-options questions under no answer key", () => {
    const questions = [
      choiceQuestion({ options: [{ id: "a", text: "Only", isCorrect: true }] }),
      writtenQuestion({ referenceAnswer: undefined }),
      choiceQuestion({ explanation: undefined }),
      choiceQuestion(),
      writtenQuestion(),
    ];

    expect(summarizeReadiness(questions)).toEqual({
      noAnswerKey: 2,
      noAnswerKeyWritten: 1,
      noExplanation: 1,
      ready: 2,
    });
  });

  it("counts a question with no model answer and no explanation under both, as its card shows both badges", () => {
    const questions = [
      writtenQuestion({ referenceAnswer: undefined, explanation: undefined }),
      choiceQuestion(),
    ];

    expect(summarizeReadiness(questions)).toEqual({
      noAnswerKey: 1,
      noAnswerKeyWritten: 1,
      noExplanation: 1,
      ready: 1,
    });
  });
});
