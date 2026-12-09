import { revalidatePath } from "next/cache";
import { afterEach, describe, expect, it, vi } from "vitest";

const {
  requireStudentSession,
  isEnrolled,
  recordStart,
  submitAnswer,
  getTest,
  findByAuthUserId,
  submitTest,
  isTestSubmitted,
  deleteSubmission,
  getActiveRedoRequest,
  resolveRedoRequest,
} = vi.hoisted(() => ({
  requireStudentSession: vi.fn(),
  isEnrolled: vi.fn(),
  recordStart: vi.fn(),
  submitAnswer: vi.fn(),
  // Every action resolves the test first — own-course by default so the
  // file's existing happy-path rows keep passing.
  getTest: vi.fn(async () => ({ courseId: "course-1" })),
  submitTest: vi.fn(),
  isTestSubmitted: vi.fn(async () => false),
  deleteSubmission: vi.fn(),
  getActiveRedoRequest: vi.fn(async (): Promise<{ id: string } | null> => null),
  resolveRedoRequest: vi.fn(),
  findByAuthUserId: vi.fn(async () => ({
    schoolIds: ["school-a", "school-b"],
  })),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireStudentSession })),
}));
vi.mock("src/lib/services-singleton", () => ({
  getEnrollmentService: vi.fn(async () => ({ isEnrolled })),
  getTestService: vi.fn(async () => ({ getTest })),
  getTestStartService: vi.fn(async () => ({ recordStart })),
  getAnswerService: vi.fn(async () => ({ submitAnswer })),
  getTestSubmissionService: vi.fn(async () => ({
    submitTest,
    isTestSubmitted,
    deleteSubmission,
  })),
  getRedoRequestService: vi.fn(async () => ({
    getActiveRedoRequest,
    resolveRedoRequest,
  })),
  getSchoolDirectory: vi.fn(async () => ({ findByAuthUserId })),
  getSchoolService: vi.fn(async () => ({
    listSchoolsForStudent: vi.fn(async (ids: string[]) =>
      ids.map((id) => ({
        id,
        name: id === "school-a" ? "Alpha School" : "Beta School",
      })),
    ),
  })),
}));

import { SignedOutError } from "src/lib/signed-out";
import { startTest, submitAnswerAction, submitTestAction } from "../actions";

const STUDENT_IN_A = {
  userId: "user-1",
  studentId: "stu-1",
  schoolId: "school-a",
};

function startFormData() {
  const fd = new FormData();
  fd.set("testId", "test-1");
  fd.set("courseId", "course-1");
  fd.set("expectedSchoolId", "school-a");
  return fd;
}

describe("startTest action", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("records a start for an enrolled student and revalidates the test page", async () => {
    // Given an enrolled student session.
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockResolvedValueOnce(true);
    recordStart.mockResolvedValueOnce(undefined);

    // When startTest is invoked.
    const result = await startTest(null, startFormData());

    // Then it succeeds, records a start for that student, and revalidates.
    expect(result.success).toBe(true);
    expect(recordStart).toHaveBeenCalledWith(
      "test-1",
      "stu-1",
      expect.any(Date),
    );
    expect(revalidatePath).toHaveBeenCalledWith(
      "/student/courses/course-1/tests/test-1",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/student/dashboard");
    expect(revalidatePath).toHaveBeenCalledWith("/student/results");
  });

  it("refuses a start from a form opened in another school, naming that school, and records no start", async () => {
    // Given a form opened in Alpha while the student's active school is now Beta.
    requireStudentSession.mockResolvedValueOnce({
      ...STUDENT_IN_A,
      schoolId: "school-b",
    });

    // When startTest is invoked with the stale form.
    const result = await startTest(null, startFormData());

    // Then it is refused with the school to switch back to, and nothing is written.
    expect(result).toEqual({
      success: false,
      message:
        "Your active school changed — switch back to Alpha School to continue",
    });
    expect(recordStart).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a start that names no school, without naming one back", async () => {
    // Given a post with no expected-school field (old cached tab, crafted post).
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    const fd = startFormData();
    fd.delete("expectedSchoolId");

    // When startTest is invoked.
    const result = await startTest(null, fd);

    // Then it is refused with the copy that names no school.
    expect(result).toEqual({
      success: false,
      message: "Your active school changed — switch back to continue",
    });
    expect(recordStart).not.toHaveBeenCalled();
  });

  it("refuses a start from a form naming a school the student does not belong to, without naming it back", async () => {
    // Given a crafted post naming a school outside the student's schools.
    requireStudentSession.mockResolvedValueOnce({
      ...STUDENT_IN_A,
      schoolId: "school-b",
    });
    const fd = startFormData();
    fd.set("expectedSchoolId", "school-z");

    // When startTest is invoked.
    const result = await startTest(null, fd);

    // Then it is refused with the copy that names no school.
    expect(result).toEqual({
      success: false,
      message: "Your active school changed — switch back to continue",
    });
    expect(recordStart).not.toHaveBeenCalled();
  });

  it("starts again once the student switches back to the school the form was opened in", async () => {
    // Given the active school is Alpha again.
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockResolvedValueOnce(true);

    // When the same form is posted.
    const result = await startTest(null, startFormData());

    // Then the start is recorded.
    expect(result.success).toBe(true);
    expect(recordStart).toHaveBeenCalledTimes(1);
  });

  it("rejects an unauthenticated caller and records no start", async () => {
    // Given no student session.
    requireStudentSession.mockRejectedValueOnce(new Error("no session"));

    // When startTest is invoked.
    const result = await startTest(null, startFormData());

    // Then it fails with a message and records no start.
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/unauthorized/i);
    expect(recordStart).not.toHaveBeenCalled();
  });

  it("rejects a student not enrolled in the course and records no start", async () => {
    // Given an authenticated student who is not enrolled.
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockResolvedValueOnce(false);

    // When startTest is invoked.
    const result = await startTest(null, startFormData());

    // Then it fails and records no start.
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/not enrolled/i);
    expect(recordStart).not.toHaveBeenCalled();
  });

  it("answers an unexpected failure with the plain retry sentence, never the raw error text", async () => {
    // Given an enrolled student whose start write fails with a database error.
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockResolvedValueOnce(true);
    recordStart.mockRejectedValueOnce(
      new Error("E11000 duplicate key error collection: lms.test_start"),
    );
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    // When startTest is invoked.
    const result = await startTest(null, startFormData());

    // Then the student reads the retry sentence and none of the database text.
    expect(result).toEqual({
      success: false,
      message: "Failed to start test. Please press Start test again.",
    });
  });

  it("answers a failed enrollment lookup with the plain retry sentence", async () => {
    // Given the enrollment read fails before the start is recorded
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockRejectedValueOnce(new Error("connection reset"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    // When startTest is invoked
    const result = await startTest(null, startFormData());

    // Then the student reads the retry sentence, and nothing is recorded
    expect(result).toEqual({
      success: false,
      message: "Failed to start test. Please press Start test again.",
    });
    expect(recordStart).not.toHaveBeenCalled();
  });

  it("answers a failed school lookup on a stale form with the plain retry sentence", async () => {
    // Given a form opened in another school and a school directory read that fails
    requireStudentSession.mockResolvedValueOnce({
      ...STUDENT_IN_A,
      schoolId: "school-b",
    });
    findByAuthUserId.mockRejectedValueOnce(new Error("connection reset"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    // When startTest is invoked
    const result = await startTest(null, startFormData());

    // Then the student reads the retry sentence
    expect(result).toEqual({
      success: false,
      message: "Failed to start test. Please press Start test again.",
    });
  });

  it("succeeds on a repeated start (idempotency delegated to the service)", async () => {
    // Given an enrolled student who already started.
    requireStudentSession.mockResolvedValue(STUDENT_IN_A);
    isEnrolled.mockResolvedValue(true);
    recordStart.mockResolvedValue(undefined);

    // When startTest is invoked twice.
    const first = await startTest(null, startFormData());
    const second = await startTest(null, startFormData());

    // Then both calls succeed (the action adds no extra guard).
    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(recordStart).toHaveBeenCalledTimes(2);
  });
});

function submitImageFormData(mediaKeys: string[]) {
  const fd = new FormData();
  fd.set("testId", "test-1");
  fd.set("courseId", "course-1");
  fd.set("expectedSchoolId", "school-a");
  fd.set("questionId", "q-1");
  fd.set("mediaKeys", JSON.stringify(mediaKeys));
  return fd;
}

describe("submitAnswerAction — image answer mediaKeys", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("rejects mediaKeys outside the caller's own answers/<studentId>/ namespace and persists nothing", async () => {
    // Given an enrolled student who submits a key owned by another student.
    requireStudentSession.mockResolvedValue(STUDENT_IN_A);
    isEnrolled.mockResolvedValue(true);

    // When submitting a foreign key alongside a valid own-namespace key.
    const result = await submitAnswerAction(
      null,
      submitImageFormData([
        "answers/stu-1/own-photo.jpg",
        "answers/victim-2/stolen-photo.jpg",
      ]),
    );

    // Then the submission is rejected and no answer is persisted — the IDOR
    // sink (a signed GET URL for the foreign key) is never reached.
    expect(result.success).toBe(false);
    expect(submitAnswer).not.toHaveBeenCalled();
  });

  it("rejects more than MAX_ANSWER_IMAGES photos (cap re-enforced on submit)", async () => {
    // Given an enrolled student who submits 4 own-namespace keys (cap is 3).
    requireStudentSession.mockResolvedValue(STUDENT_IN_A);
    isEnrolled.mockResolvedValue(true);

    const result = await submitAnswerAction(
      null,
      submitImageFormData([
        "answers/stu-1/a.jpg",
        "answers/stu-1/b.jpg",
        "answers/stu-1/c.jpg",
        "answers/stu-1/d.jpg",
      ]),
    );

    // Then it is rejected and nothing is persisted.
    expect(result.success).toBe(false);
    expect(submitAnswer).not.toHaveBeenCalled();
  });

  it("accepts keys that all live under the caller's own namespace", async () => {
    // Given an enrolled student submitting their own valid photo keys.
    requireStudentSession.mockResolvedValue(STUDENT_IN_A);
    isEnrolled.mockResolvedValue(true);
    submitAnswer.mockResolvedValue(undefined);

    const result = await submitAnswerAction(
      null,
      submitImageFormData(["answers/stu-1/a.jpg", "answers/stu-1/b.jpg"]),
    );

    // Then it succeeds and persists exactly those keys as an image answer.
    expect(result.success).toBe(true);
    expect(submitAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        answer: {
          type: "image",
          mediaKeys: ["answers/stu-1/a.jpg", "answers/stu-1/b.jpg"],
        },
      }),
    );
  });
});

function submitFreeTextFormData(answer: string) {
  const fd = new FormData();
  fd.set("testId", "test-1");
  fd.set("courseId", "course-1");
  fd.set("expectedSchoolId", "school-a");
  fd.set("questionId", "q-1");
  fd.set("answer", answer);
  return fd;
}

describe("submitAnswerAction — free_text blank guard", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("rejects a whitespace-only free_text answer without calling the answer service", async () => {
    // Given an enrolled student who submits only whitespace.
    requireStudentSession.mockResolvedValue(STUDENT_IN_A);
    isEnrolled.mockResolvedValue(true);

    // When submitting a whitespace-only answer.
    const result = await submitAnswerAction(
      null,
      submitFreeTextFormData("   "),
    );

    // Then it is rejected early — no round trip to the answer service.
    expect(result.success).toBe(false);
    expect(submitAnswer).not.toHaveBeenCalled();
  });
});

describe("submitAnswerAction — stale school tab", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("refuses an answer from a form opened in another school, naming that school, and saves nothing", async () => {
    // Given a form opened in Alpha while the student's active school is now Beta.
    requireStudentSession.mockResolvedValueOnce({
      ...STUDENT_IN_A,
      schoolId: "school-b",
    });

    // When the stale form posts an answer.
    const result = await submitAnswerAction(
      null,
      submitFreeTextFormData("my answer"),
    );

    // Then it is refused with the school to switch back to, and nothing is saved.
    expect(result).toEqual({
      success: false,
      message:
        "Your active school changed — switch back to Alpha School to continue",
    });
    expect(submitAnswer).not.toHaveBeenCalled();
  });
});

describe("submitTestAction — stale school tab", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  function submitTestFormData() {
    const fd = new FormData();
    fd.set("testId", "test-1");
    fd.set("courseId", "course-1");
    fd.set("expectedSchoolId", "school-a");
    return fd;
  }

  it("refuses a submit from a form opened in another school, naming that school, and submits nothing", async () => {
    // Given a form opened in Alpha while the student's active school is now Beta.
    requireStudentSession.mockResolvedValueOnce({
      ...STUDENT_IN_A,
      schoolId: "school-b",
    });

    // When the stale form posts the submission (a deadline auto-submit posts the same form).
    const result = await submitTestAction(null, submitTestFormData());

    // Then it is refused with the school to switch back to, and nothing is submitted.
    expect(result).toEqual({
      success: false,
      message:
        "Your active school changed — switch back to Alpha School to continue",
    });
    expect(submitTest).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("submits once the student is back in the school the form was opened in", async () => {
    // Given the active school is Alpha again and the student is enrolled.
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockResolvedValueOnce(true);

    // When the same form is posted.
    const result = await submitTestAction(null, submitTestFormData());

    // Then the test is submitted for grading.
    expect(result.success).toBe(true);
    expect(submitTest).toHaveBeenCalledWith("test-1", "stu-1");
    expect(revalidatePath).toHaveBeenCalledWith("/student/dashboard");
    expect(revalidatePath).toHaveBeenCalledWith("/student/results");
  });

  it("hands in a redo in place of the old hand-in and refreshes home and All results", async () => {
    // Given the teacher opened a redo on the student's handed-in test
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockResolvedValueOnce(true);
    getActiveRedoRequest.mockResolvedValueOnce({ id: "redo-1" });

    // When the student hands the redo in
    const result = await submitTestAction(null, submitTestFormData());

    // Then the old hand-in makes way for the new one, the redo closes, and the lists refresh
    expect(result.success).toBe(true);
    expect(deleteSubmission).toHaveBeenCalledWith("test-1", "stu-1");
    expect(submitTest).toHaveBeenCalledWith("test-1", "stu-1");
    // Deleting after submitting would erase the new hand-in
    expect(deleteSubmission.mock.invocationCallOrder[0]).toBeLessThan(
      submitTest.mock.invocationCallOrder[0],
    );
    expect(resolveRedoRequest).toHaveBeenCalledWith("test-1", "stu-1");
    expect(revalidatePath).toHaveBeenCalledWith("/student/dashboard");
    expect(revalidatePath).toHaveBeenCalledWith("/student/results");
  });

  it("treats a late hand-in as done when the server already handed the test in", async () => {
    // Given the server handed the test in at the deadline, so a second submit would be refused.
    requireStudentSession.mockResolvedValueOnce(STUDENT_IN_A);
    isEnrolled.mockResolvedValueOnce(true);
    isTestSubmitted.mockResolvedValueOnce(true);
    submitTest.mockRejectedValueOnce(
      new Error("Test has already been submitted"),
    );

    // When the browser's late hand-in posts.
    const result = await submitTestAction(null, submitTestFormData());

    // Then the student sees success and the test page is refreshed to the result.
    expect(result).toEqual({
      success: true,
      message: "Test submitted for grading",
    });
    expect(revalidatePath).toHaveBeenCalledWith(
      "/student/courses/course-1/tests/test-1",
    );
    expect(revalidatePath).toHaveBeenCalledWith("/student/courses/course-1");
    expect(revalidatePath).toHaveBeenCalledWith("/student/dashboard");
    expect(revalidatePath).toHaveBeenCalledWith("/student/results");
  });
});

describe("Feature: saving an answer after the login ended", () => {
  it("answers with the signed-out reply and saves nothing when no one is signed in", async () => {
    requireStudentSession.mockRejectedValueOnce(new SignedOutError("student"));
    const form = new FormData();
    form.set("answer", "Paris");

    const result = await submitAnswerAction(null, form);

    expect(result).toEqual({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to save your answer.",
    });
    expect(submitAnswer).not.toHaveBeenCalled();
  });

  it("keeps the plain refusal when a signed-in person is not a student", async () => {
    requireStudentSession.mockRejectedValueOnce(
      new Error("Unauthorized: student access required"),
    );

    const result = await submitAnswerAction(null, new FormData());

    expect(result).toEqual({
      success: false,
      message: "Unauthorized: student access required",
    });
  });
});

describe("Feature: acting after the login ended", () => {
  it.each([
    ["startTest", startTest, "start the test"],
    ["submitTestAction", submitTestAction, "submit the test"],
  ] as const)(
    "%s answers with the signed-out reply",
    async (_name, action, ending) => {
      requireStudentSession.mockRejectedValueOnce(
        new SignedOutError("student"),
      );

      const result = await action(null, new FormData());

      expect(result).toEqual({
        success: false,
        signedOut: true,
        message: `You were signed out. Sign in again to ${ending}.`,
      });
    },
  );
});
