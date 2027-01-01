// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../document-extract", () => ({
  extractDocx: vi.fn(),
  extractTextFromPdf: vi.fn(),
}));
vi.mock("../actions", () => ({
  parseQuestionsAction: vi.fn(),
  importAiQuestionsAction: vi.fn(),
  retryQuestionAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  unstable_rethrow: vi.fn(),
}));

import { parseQuestionsAction } from "../actions";
import { type ExtractedDocument, extractDocx } from "../document-extract";
import { ImportAiProvider } from "../import-ai-form.state";
import {
  ImportAiFilePicker,
  QuestionPreviewList,
} from "../question-preview.ui";
import { LeftOutKind } from "../word-equations";

afterEach(() => {
  vi.resetAllMocks();
});

/** Uploads a Word file whose reading left out the given items, and waits for the review screen. */
async function reviewAfterReading(
  leftOut: ExtractedDocument["leftOut"],
): Promise<void> {
  const user = userEvent.setup();
  vi.mocked(extractDocx).mockResolvedValue({
    text: "document text",
    pictures: [],
    leftOut,
  });
  vi.mocked(parseQuestionsAction).mockResolvedValue({
    success: true,
    message: "Extracted 1 question(s)",
    questions: [{ title: "Câu 1", content: "Tính x.", type: "free_text" }],
  });
  render(
    <ImportAiProvider>
      <ImportAiFilePicker />
      <QuestionPreviewList
        testId="test-1"
        courseId="course-1"
        existingQuestionCount={0}
        answeredStudentCount={0}
        highestExistingQuestionNumber={0}
      />
    </ImportAiProvider>,
  );
  await user.upload(
    screen.getByLabelText(/document/i),
    new File(["dummy"], "de-kiem-tra.docx"),
  );
  await screen.findByText("Question 1: Câu 1");
}

describe("Feature: the teacher learns what the import could not read", () => {
  it("lists each left-out equation and picture with the words before it", async () => {
    await reviewAfterReading([
      { kind: LeftOutKind.Equation, after: "Câu 3: Giải phương trình" },
      { kind: LeftOutKind.Picture, after: "" },
    ]);

    const section = screen.getByRole("region", {
      name: "Left out of the import",
    });
    const items = within(section).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Equation after “Câu 3: Giải phương trình”",
      "Picture at the start of the document",
    ]);
  });

  it("shows nothing when the whole document was read", async () => {
    await reviewAfterReading([]);

    expect(screen.queryByText("Left out of the import")).toBeNull();
  });
});
