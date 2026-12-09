// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitAnswerAction } from "../actions";
import { AnswerForm } from "../answer-form";

vi.mock("../actions", () => ({ submitAnswerAction: vi.fn() }));
vi.mock("../answer-image-actions", () => ({
  requestAnswerImageUploadSlotsAction: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(submitAnswerAction).mockResolvedValue({
    success: true,
    message: "Answer submitted successfully",
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("Feature: Submit answer is disabled until there is something to submit", () => {
  it("free text: disables Submit answer when nothing has been typed", () => {
    // Given a free-text question with no prior answer
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer=""
      />,
    );

    // Then Submit answer starts out disabled
    expect(
      screen.getByRole("button", { name: "Submit answer" }),
    ).toBeDisabled();
  });

  it("free text: enables Submit answer once non-blank text is typed", async () => {
    // Given a free-text question with no prior answer
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer=""
      />,
    );

    // When the student types an answer
    await user.type(
      screen.getByPlaceholderText("Type your answer here..."),
      "Paris",
    );

    // Then Submit answer becomes enabled
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeEnabled();
  });

  it("free text: keeps Submit answer disabled for whitespace-only text", async () => {
    // Given a free-text question with no prior answer
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer=""
      />,
    );

    // When the student types only spaces
    await user.type(
      screen.getByPlaceholderText("Type your answer here..."),
      "   ",
    );

    // Then Submit answer stays disabled
    expect(
      screen.getByRole("button", { name: "Submit answer" }),
    ).toBeDisabled();
  });

  it("MC: disables Submit answer when nothing is ticked", () => {
    // Given a multi-select question with no prior selection
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="multi_select"
        options={[
          { id: "opt-1", text: "A" },
          { id: "opt-2", text: "B" },
        ]}
        existingSelectedIds={[]}
      />,
    );

    // Then Submit answer starts out disabled
    expect(
      screen.getByRole("button", { name: "Submit answer" }),
    ).toBeDisabled();
  });

  it("MC: enables Submit answer once an option is ticked", async () => {
    // Given a multi-select question with no prior selection
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="multi_select"
        options={[
          { id: "opt-1", text: "A" },
          { id: "opt-2", text: "B" },
        ]}
        existingSelectedIds={[]}
      />,
    );

    // When the student ticks an option
    await user.click(screen.getByRole("checkbox", { name: "A" }));

    // Then Submit answer becomes enabled
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeEnabled();
  });

  it("image: disables Submit answer until a photo is selected", async () => {
    // Given an image-answer question with no prior submission
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="image_answer"
        existingImageCount={0}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Submit answer" }),
    ).toBeDisabled();

    // When the student picks a photo
    const photo = new File(["x"], "work.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Choose photo"), photo);

    // Then Submit answer becomes enabled
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeEnabled();
  });
});

describe("Feature: a refused submit keeps what the student entered", () => {
  it("free text: keeps the typed answer on screen after a refusal", async () => {
    // Given a free-text question and a submit that will be refused
    const user = userEvent.setup();
    vi.mocked(submitAnswerAction).mockResolvedValue({
      success: false,
      message: "Time limit exceeded",
    });
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer=""
      />,
    );

    // When the student types and submits
    await user.type(
      screen.getByPlaceholderText("Type your answer here..."),
      "Paris",
    );
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    await screen.findByText("Time limit exceeded");

    // Then the box still shows what was typed — read right after the
    // refusal, since retyping would append to whatever a reset left behind.
    expect(screen.getByPlaceholderText("Type your answer here...")).toHaveValue(
      "Paris",
    );
  });

  it("MC: keeps the ticked option visibly checked after a refusal", async () => {
    // Given a multi-select question and a submit that will be refused
    const user = userEvent.setup();
    vi.mocked(submitAnswerAction).mockResolvedValue({
      success: false,
      message: "Time limit exceeded",
    });
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="multi_select"
        options={[
          { id: "opt-1", text: "A" },
          { id: "opt-2", text: "B" },
        ]}
        existingSelectedIds={[]}
      />,
    );

    // When the student ticks an option and submits
    await user.click(screen.getByRole("checkbox", { name: "A" }));
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    await screen.findByText("Time limit exceeded");

    // Then the tick is still visibly checked — read right after the
    // refusal, since a reset reverts the DOM tick while state keeps the pick.
    expect(screen.getByRole("checkbox", { name: "A" })).toBeChecked();
  });
});

describe("Feature: re-opening a saved answer after Cancel discards the unsaved edit", () => {
  it("free text: re-clicking Edit answer after Cancel shows the saved answer, not the discarded draft", async () => {
    // Given a free-text question with a saved answer
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer="Saved answer"
      />,
    );

    // When the student edits the box, cancels, then edits again
    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    const textarea = screen.getByPlaceholderText("Type your answer here...");
    await user.clear(textarea);
    await user.type(textarea, "Unsaved draft");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Edit answer" }));

    // Then the box shows the saved answer, not the discarded draft
    expect(screen.getByPlaceholderText("Type your answer here...")).toHaveValue(
      "Saved answer",
    );
  });

  it("MC: clicking Cancel after changing picks shows the saved picks again, not the unsaved ones", async () => {
    // Given a multi-select question with a saved pick of option A
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="multi_select"
        options={[
          { id: "opt-1", text: "A" },
          { id: "opt-2", text: "B" },
        ]}
        existingSelectedIds={["opt-1"]}
      />,
    );

    // When the student edits, switches to option B, then cancels
    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    await user.click(screen.getByRole("checkbox", { name: "A" }));
    await user.click(screen.getByRole("checkbox", { name: "B" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Then the read-only view shows the saved pick (A), not the unsaved one (B)
    const savedList = screen.getByRole("list", {
      name: "Your submitted answer",
    });
    const [savedA, savedB] = within(savedList).getAllByRole("listitem");
    expect(savedA).toHaveAttribute("aria-current", "true");
    expect(savedB).not.toHaveAttribute("aria-current", "true");

    // And editing again starts from the saved pick, not the discarded one
    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    expect(screen.getByRole("checkbox", { name: "A" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "B" })).not.toBeChecked();
  });
});

describe("Feature: answer card buttons and the submitted-answer list", () => {
  it("MC: a saved pick shows in a read-only list with the pick marked, and Edit answer then Cancel returns to it", async () => {
    // Given a single-choice question already answered with B
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="single_select"
        options={[
          { id: "opt-1", text: "A" },
          { id: "opt-2", text: "B" },
        ]}
        existingSelectedIds={["opt-2"]}
      />,
    );

    // Then the submitted answer is a read-only list with only the pick marked
    const list = screen.getByRole("list", { name: "Your submitted answer" });
    const [a, b] = within(list).getAllByRole("listitem");
    expect(b).toHaveAttribute("aria-current", "true");
    expect(a).not.toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();

    // When the student clicks Edit answer
    await user.click(screen.getByRole("button", { name: "Edit answer" }));

    // Then the options reopen with Submit answer and Cancel
    expect(screen.getByRole("radio", { name: "B" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeEnabled();

    // When the student cancels
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Then the read-only list is back
    expect(
      screen.getByRole("list", { name: "Your submitted answer" }),
    ).toBeInTheDocument();
  });

  it("MC: a first answer offers Submit answer with no Cancel, since there is no saved answer to go back to", async () => {
    // Given a single-choice question not answered yet
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="single_select"
        options={[
          { id: "opt-1", text: "A" },
          { id: "opt-2", text: "B" },
        ]}
        existingSelectedIds={[]}
      />,
    );

    // When the student picks an option
    await user.click(screen.getByRole("radio", { name: "A" }));

    // Then Submit answer is ready and there is no Cancel
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Cancel" }),
    ).not.toBeInTheDocument();
  });
});

describe("Feature: saving after the login ended", () => {
  it("keeps the typed answer and shows the message with a Sign in link that opens a new tab", async () => {
    // Given a save that comes back signed out
    const user = userEvent.setup();
    vi.mocked(submitAnswerAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to save your answer.",
    });
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="free_text"
        existingAnswer=""
      />,
    );

    // When the student types and submits
    await user.type(
      screen.getByPlaceholderText("Type your answer here..."),
      "Paris",
    );
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    await screen.findByText(/You were signed out/);

    // Then the answer is still in the box and Sign in opens the student sign-in in a new tab
    expect(screen.getByPlaceholderText("Type your answer here...")).toHaveValue(
      "Paris",
    );
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/student/login");
    expect(link).toHaveAttribute("target", "_blank");
  });
});
