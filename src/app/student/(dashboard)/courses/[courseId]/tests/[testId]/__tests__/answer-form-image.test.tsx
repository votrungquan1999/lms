// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { submitAnswerAction } from "../actions";
import { AnswerForm } from "../answer-form";
import { requestAnswerImageUploadSlotsAction } from "../answer-image-actions";

vi.mock("../actions", () => ({ submitAnswerAction: vi.fn() }));
vi.mock("../answer-image-actions", () => ({
  requestAnswerImageUploadSlotsAction: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(submitAnswerAction).mockResolvedValue({
    success: true,
    message: "Answer submitted successfully",
  });
  vi.mocked(requestAnswerImageUploadSlotsAction).mockResolvedValue({
    success: true,
    message: "Upload slots created",
    slots: [
      {
        key: "answers/student-7/photo.png",
        url: "https://fake-s3.local/put/answers/student-7/photo.png",
        contentType: "image/png",
        fileName: "work.png",
        size: 1000,
        order: 0,
      },
    ],
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Feature: student answers an image-answer question", () => {
  it("uploads the chosen photo and submits its key as the answer", async () => {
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

    // When the student picks a photo of their work and submits
    const photo = new File(["x"], "work.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Choose photo"), photo);
    expect(screen.getByText("work.png")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Submit answer" }));

    // Then the photo is PUT to its presigned slot and the key is submitted
    await waitFor(() => expect(submitAnswerAction).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "https://fake-s3.local/put/answers/student-7/photo.png",
      expect.objectContaining({ method: "PUT" }),
    );
    const formData = vi.mocked(submitAnswerAction).mock.calls[0][1];
    expect(JSON.parse(formData.get("mediaKeys") as string)).toEqual([
      "answers/student-7/photo.png",
    ]);
  });

  it("fills one list from Take photo and Choose photo, each thumbnail with its own remove button", async () => {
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

    // When the student takes one photo and chooses another
    await user.upload(
      screen.getByLabelText("Take photo"),
      new File(["x"], "camera.jpg", { type: "image/jpeg" }),
    );
    await user.upload(
      screen.getByLabelText("Choose photo"),
      new File(["y"], "gallery.png", { type: "image/png" }),
    );

    // Then both show as thumbnails in one list with the count and the limits
    const list = screen.getByRole("list", { name: "Your photos" });
    expect(within(list).getByAltText("camera.jpg")).toBeInTheDocument();
    expect(within(list).getByAltText("gallery.png")).toBeInTheDocument();
    expect(screen.getByText("Your photos · 2 of 3")).toBeInTheDocument();
    expect(
      screen.getByText("Up to 3 photos. PNG, JPEG or WebP, 10 MB each."),
    ).toBeInTheDocument();

    // And removing the first leaves the second, renumbered
    await user.click(screen.getByRole("button", { name: "Remove photo 1" }));
    expect(within(list).queryByAltText("camera.jpg")).not.toBeInTheDocument();
    expect(within(list).getByAltText("gallery.png")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove photo 1" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove photo 2" }),
    ).not.toBeInTheDocument();
  });

  it("says new photos replace the submitted ones while editing, and Cancel keeps the old photos", async () => {
    // Given a photo question with 2 submitted photos
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="image_answer"
        existingImageCount={2}
      />,
    );
    expect(screen.getByText("2 photos submitted.")).toBeInTheDocument();

    // When the student starts editing
    await user.click(screen.getByRole("button", { name: "Edit answer" }));

    // Then the edit view says the new photos replace the 2 submitted ones
    expect(
      screen.getByText("These photos replace the 2 you submitted"),
    ).toBeInTheDocument();

    // And Cancel returns to the submitted photos
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("2 photos submitted.")).toBeInTheDocument();
    expect(
      screen.queryByText("These photos replace the 2 you submitted"),
    ).not.toBeInTheDocument();
  });

  it("starts the edit view with no photos after the picked photos were saved", async () => {
    // Given a photo question where the student picked a photo and saved it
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
    await user.upload(
      screen.getByLabelText("Choose photo"),
      new File(["x"], "work.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    await user.click(
      await screen.findByRole("button", { name: "Edit answer" }),
    );

    // Then the edit view shows no thumbnails of the saved photo
    expect(screen.queryByAltText("work.png")).not.toBeInTheDocument();
    expect(screen.queryByText(/Your photos/)).not.toBeInTheDocument();
  });

  it("drops the photos picked before Cancel", async () => {
    // Given a photo question with 1 submitted photo, being edited
    const user = userEvent.setup();
    render(
      <AnswerForm
        testId="test-1"
        courseId="course-1"
        schoolId="school-a"
        questionId="q-1"
        questionType="image_answer"
        existingImageCount={1}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Edit answer" }));
    await user.upload(
      screen.getByLabelText("Choose photo"),
      new File(["x"], "draft.png", { type: "image/png" }),
    );
    expect(screen.getByAltText("draft.png")).toBeInTheDocument();

    // When the student cancels and edits again
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Edit answer" }));

    // Then the cancelled pick is gone
    expect(screen.queryByAltText("draft.png")).not.toBeInTheDocument();
  });

  it("refuses a fourth photo from the other picker and keeps the three picked", async () => {
    // Given three photos picked through both pickers
    const user = userEvent.setup({ applyAccept: false });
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
    await user.upload(screen.getByLabelText("Choose photo"), [
      new File(["1"], "a.png", { type: "image/png" }),
      new File(["2"], "b.png", { type: "image/png" }),
    ]);
    await user.upload(
      screen.getByLabelText("Take photo"),
      new File(["3"], "c.png", { type: "image/png" }),
    );

    // When a fourth comes in through the camera picker
    await user.upload(
      screen.getByLabelText("Take photo"),
      new File(["4"], "d.png", { type: "image/png" }),
    );

    // Then it is refused with the message and the three stay
    expect(screen.getByText("You can attach at most 3 photos")).toBeVisible();
    const list = within(screen.getByRole("list", { name: "Your photos" }));
    expect(list.getAllByRole("listitem")).toHaveLength(3);
    expect(list.queryByAltText("d.png")).toBeNull();
  });
});

describe("Feature: sending photos after the login ended", () => {
  it("shows the Sign in link and keeps the chosen photo when the upload step finds the login gone", async () => {
    // Given the upload-slot step comes back signed out
    const user = userEvent.setup();
    vi.mocked(requestAnswerImageUploadSlotsAction).mockResolvedValue({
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
        questionType="image_answer"
        existingImageCount={0}
      />,
    );

    // When the student picks a photo and submits
    await user.upload(
      screen.getByLabelText("Choose photo"),
      new File(["x"], "work.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    await screen.findByText(/You were signed out/);

    // Then the Sign in link shows, the photo stays and nothing was submitted
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/student/login");
    expect(screen.getByText("work.png")).toBeInTheDocument();
    expect(submitAnswerAction).not.toHaveBeenCalled();
  });
});
