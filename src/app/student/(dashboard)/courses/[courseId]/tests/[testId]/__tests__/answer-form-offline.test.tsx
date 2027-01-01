// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitAnswerAction } from "../actions";
import { AnswerForm } from "../answer-form";
import { requestAnswerImageUploadSlotsAction } from "../answer-image-actions";
import { TestTakingProvider, useUnsavedIds } from "../test-taking.state";

vi.mock("../actions", () => ({ submitAnswerAction: vi.fn() }));
vi.mock("../answer-image-actions", () => ({
  requestAnswerImageUploadSlotsAction: vi.fn(),
}));

const NOT_SAVED = "Not saved. Check your internet and try again.";
const offline = new TypeError("Failed to fetch");
const ids = {
  testId: "test-1",
  courseId: "course-1",
  schoolId: "school-a",
  questionId: "q-1",
};

function UnsavedList() {
  return <p>Unsaved: {useUnsavedIds().join(", ") || "none"}</p>;
}

function renderForm(form: React.ReactNode) {
  render(
    <TestTakingProvider studentId="s-1" testId="test-1" questionIds={["q-1"]}>
      <UnsavedList />
      {form}
    </TestTakingProvider>,
  );
}

const save = () =>
  userEvent.click(screen.getByRole("button", { name: "Save answer" }));

beforeEach(() => {
  vi.mocked(submitAnswerAction).mockRejectedValue(offline);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("Feature: the internet drops while a student saves an answer", () => {
  it("keeps a written answer in the box, still counted as unsaved, and saves it on the next try", async () => {
    // Given a student whose written answer fails to send
    renderForm(
      <AnswerForm {...ids} questionType="free_text" existingAnswer="" />,
    );
    const box = screen.getByPlaceholderText("Type your answer here...");
    await userEvent.type(box, "Đáp án: x = 2");
    await save();

    // Then the message shows and nothing typed is lost
    expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
    expect(box).toHaveValue("Đáp án: x = 2");
    expect(screen.getByText("Unsaved: q-1")).toBeInTheDocument();

    // When the internet is back and they press Save answer again
    vi.mocked(submitAnswerAction).mockResolvedValue({
      success: true,
      message: "Answer submitted successfully",
    });
    await save();

    // Then the same text is sent and nothing is unsaved
    expect(await screen.findByText("Unsaved: none")).toBeInTheDocument();
    const sent = vi.mocked(submitAnswerAction).mock.calls[1][1];
    expect(sent.get("answer")).toBe("Đáp án: x = 2");
  });

  it("keeps the picked choice", async () => {
    renderForm(
      <AnswerForm
        {...ids}
        questionType="single_select"
        options={[
          { id: "a", text: "Hà Nội" },
          { id: "b", text: "Huế" },
        ]}
        existingSelectedIds={[]}
      />,
    );
    await userEvent.click(screen.getByRole("radio", { name: /Huế/ }));
    await save();

    expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Huế/ })).toBeChecked();
    expect(screen.getByText("Unsaved: q-1")).toBeInTheDocument();
  });

  it.each([
    [
      "asking where to upload",
      () =>
        vi
          .mocked(requestAnswerImageUploadSlotsAction)
          .mockRejectedValue(offline),
    ],
    [
      "sending the photo",
      () => {
        vi.mocked(requestAnswerImageUploadSlotsAction).mockResolvedValue({
          success: true,
          message: "",
          slots: [
            {
              key: "k",
              url: "https://fake-s3.local/k",
              contentType: "image/png",
              fileName: "bai-lam.png",
              size: 1,
              order: 0,
            },
          ],
        });
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(offline));
      },
    ],
  ])("keeps the chosen photo when it drops while %s", async (_step, drop) => {
    drop();
    renderForm(
      <AnswerForm
        {...ids}
        questionType="image_answer"
        existingImageCount={0}
      />,
    );
    await userEvent.upload(
      screen.getByLabelText("Choose photo"),
      new File(["x"], "bai-lam.png", { type: "image/png" }),
    );
    await save();

    expect(await screen.findByText(NOT_SAVED)).toBeInTheDocument();
    expect(screen.getByText("bai-lam.png")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Unsaved: q-1")).toBeInTheDocument(),
    );
    expect(submitAnswerAction).not.toHaveBeenCalled();
  });
});
