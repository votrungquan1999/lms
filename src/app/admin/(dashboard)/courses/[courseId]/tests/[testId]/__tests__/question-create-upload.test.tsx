// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Db } from "mongodb";
import type { CourseDocument } from "src/lib/course-service";
import { formatPictureLink } from "src/lib/picture-links";
import type { TestDocument } from "src/lib/test-service";
import { TEST_SCHOOL, TEST_SCHOOL_ID } from "src/tests/create-test-db";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QuestionCreatePanel } from "../question-edit.state";

/**
 * Integration: the add-question form's submit path runs the REAL server
 * actions (requestUploadSlotsAction + addQuestionAction) against a real test DB
 * and the deterministic fake S3. Only the browser→S3 PUT (global.fetch) is
 * mocked — our own server code is exercised end to end.
 */

// Real DB-backed services + deterministic fake S3.
vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
// Irrelevant to the upload behavior under test.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// headers() is awaited then handed to requireAdminSession (separately stubbed).
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

const requireAdminSession = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireAdminSession })),
}));

let db: Db;

beforeEach(async () => {
  const setup = await setupTestDb();
  db = setup.db;
  requireAdminSession.mockResolvedValue({
    userId: "admin-1",
    role: "admin",
    school: TEST_SCHOOL,
  });
  // The form is rendered with fixed testId="test-1"/courseId="course-1" —
  // the parent check now needs a real test with those exact ids.
  await db.collection<CourseDocument>("course").insertOne({
    id: "course-1",
    title: "Course",
    description: "",
    createdAt: new Date(),
    createdBy: "admin-1",
    updatedAt: null,
    updatedBy: null,
    materials: [],
    inviteToken: null,
    schoolId: TEST_SCHOOL_ID,
  });
  await db.collection<TestDocument>("test").insertOne({
    id: "test-1",
    courseId: "course-1",
    title: "Test",
    description: "",
    showCorrectAnswerAfterSubmit: true,
    showGradeAfterSubmit: true,
    answerRevealMode: "plain",
    timeLimitMinutes: null,
    isPractice: false,
    correctAnswersReleasedAt: null,
    gradesReleasedAt: null,
    createdAt: new Date(),
    createdBy: "admin-1",
    updatedAt: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    schoolId: TEST_SCHOOL_ID,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 200 })),
  );
});

afterEach(async () => {
  await teardownTestDb();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Feature: New question form — media upload on submit", () => {
  describe("Scenario: Admin submits a question with media", () => {
    it("PUTs each selected file to its presigned slot with a matching content-type", async () => {
      // Given — a question with two media files selected
      const user = userEvent.setup();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const png = new File(["a"], "photo.png", { type: "image/png" });
      const mp4 = new File(["b"], "clip.mp4", { type: "video/mp4" });
      await user.upload(screen.getByLabelText("Pictures and video (up to 3)"), [
        png,
        mp4,
      ]);
      await user.type(
        screen.getByLabelText("Title", { exact: true }),
        "Q with media",
      );

      // When
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      // Then — one PUT per file, to a presigned slot URL, with matching type
      const fetchMock = vi.mocked(fetch);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      const calls = fetchMock.mock.calls;
      const urls = calls.map(([url]) => String(url));
      const types = calls.map(
        ([, init]) => (init as RequestInit).headers as Record<string, string>,
      );
      expect(
        urls.every((u) => u.startsWith("https://fake-s3.local/put/")),
      ).toBe(true);
      expect(
        calls.every(([, init]) => (init as RequestInit).method === "PUT"),
      ).toBe(true);
      expect(types.map((h) => h["Content-Type"]).sort()).toEqual([
        "image/png",
        "video/mp4",
      ]);
    });

    it("persists the created question with its media in the listed order", async () => {
      // Given — two files selected in a known order
      const user = userEvent.setup();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const png = new File(["a"], "first.png", { type: "image/png" });
      const mp4 = new File(["b"], "second.mp4", { type: "video/mp4" });
      await user.upload(screen.getByLabelText("Pictures and video (up to 3)"), [
        png,
        mp4,
      ]);
      await user.type(
        screen.getByLabelText("Title", { exact: true }),
        "Ordered media",
      );

      // When
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      // Then — the persisted question carries both media entries, in order
      await waitFor(async () => {
        const [question] =
          await getTestServices().questionService.listQuestions("test-1");
        expect(question?.media).toHaveLength(2);
      });
      const [question] =
        await getTestServices().questionService.listQuestions("test-1");
      expect(question.media.map((m) => m.contentType)).toEqual([
        "image/png",
        "video/mp4",
      ]);
      expect(question.media.map((m) => m.order)).toEqual([0, 1]);
      expect(
        question.media.every((m) =>
          m.key.startsWith(`media/schools/${TEST_SCHOOL_ID}/questions/`),
        ),
      ).toBe(true);
    });
  });

  describe("Scenario: Admin places a picture with an [image N] marker", () => {
    it("stores the marker in the title, text and options as a link to the uploaded picture", async () => {
      // Given a picture picked and its marker typed into the title, text and an option
      const user = userEvent.setup();
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      await user.upload(
        screen.getByLabelText("Pictures and video (up to 3)"),
        new File(["a"], "figure.png", { type: "image/png" }),
      );
      await user.click(screen.getByRole("radio", { name: "Single choice" }));
      await user.type(
        screen.getByLabelText("Title", { exact: true }),
        "Read [[image 1]",
      );
      await user.type(
        screen.getByLabelText("Question text (Markdown)"),
        "Look at [[image 1] and [[image 2]",
      );
      await user.type(screen.getByLabelText("Option 1"), "[[image 1]");
      await user.type(screen.getByLabelText("Option 2"), "none");
      await user.click(
        screen.getByRole("radio", { name: "Mark option 2 correct" }),
      );

      // When it is saved
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      // Then each known marker became a link to the stored picture, and an unknown number stayed as typed
      await waitFor(async () => {
        expect(
          await getTestServices().questionService.listQuestions("test-1", {
            raw: true,
          }),
        ).toHaveLength(1);
      });
      const [question] = await getTestServices().questionService.listQuestions(
        "test-1",
        { raw: true },
      );
      const link = formatPictureLink(question.media[0].key);
      expect(question.title).toBe(`Read ${link}`);
      expect(question.content).toBe(`Look at ${link} and [image 2]`);
      expect(
        question.type === "single_select" && question.options[0].text,
      ).toBe(link);
    });
  });

  describe("Scenario: A media upload fails during submit", () => {
    it("surfaces an error, keeps the files, and does not create the question", async () => {
      // Given — the browser→S3 PUT will fail
      const user = userEvent.setup();
      vi.stubGlobal(
        "fetch",
        vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
      );
      render(<QuestionCreatePanel testId="test-1" courseId="course-1" />);
      const png = new File(["a"], "photo.png", { type: "image/png" });
      await user.upload(
        screen.getByLabelText("Pictures and video (up to 3)"),
        png,
      );
      await user.type(
        screen.getByLabelText("Title", { exact: true }),
        "Will fail",
      );

      // When
      await user.click(screen.getByRole("button", { name: /^Save$/ }));

      // Then — an error is shown to the admin
      await waitFor(() =>
        expect(
          screen.getByText("Not saved. Check your internet and try again."),
        ).toBeInTheDocument(),
      );
      // ...the selected file remains for retry...
      expect(screen.getByText(/^photo\.png/)).toBeInTheDocument();
      // ...and no question was created.
      const questions =
        await getTestServices().questionService.listQuestions("test-1");
      expect(questions).toHaveLength(0);
    });
  });
});
