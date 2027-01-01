import { describe, expect, it, vi } from "vitest";

const {
  requireAdminSession,
  buildReport,
  renderResultsReportToBuffer,
  isEnrolled,
  getTest,
  findByIds,
  getCourse,
} = vi.hoisted(() => ({
  requireAdminSession: vi.fn(),
  buildReport: vi.fn(),
  renderResultsReportToBuffer: vi.fn(),
  isEnrolled: vi.fn(),
  getTest: vi.fn(),
  // Every requested student is one of this school's.
  findByIds: vi.fn(async (ids: string[]) => ids.map((id) => ({ id }))),
  // Every requested course is one of this school's.
  getCourse: vi.fn(async (id: string) => ({ id })),
}));

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireAdminSession })),
}));

vi.mock("src/lib/services-singleton", () => ({
  getCourseService: vi.fn(async () => ({ getCourse })),
  getEnrollmentService: vi.fn(async () => ({ isEnrolled })),
  getStudentService: vi.fn(async () => ({ findByIds })),
  getTestService: vi.fn(async () => ({ getTest })),
  getQuestionService: vi.fn(async () => ({})),
  getAnswerService: vi.fn(async () => ({})),
  getGradeService: vi.fn(async () => ({})),
  getTestStatusService: vi.fn(async () => ({})),
  getTestFeedbackService: vi.fn(async () => ({})),
}));

vi.mock("src/lib/results-report-assembler", () => ({
  ResultsReportAssembler: vi.fn(function ResultsReportAssembler() {
    return { buildReport };
  }),
}));

vi.mock("src/lib/results-report-pdf", () => ({ renderResultsReportToBuffer }));

import { TEST_SCHOOL } from "src/tests/create-test-db";
import { GET } from "../route";

describe("results-report download route", () => {
  it("rejects a non-admin request without returning a PDF body", async () => {
    // Given the admin guard rejects (no admin session).
    requireAdminSession.mockRejectedValueOnce(
      new Error("Unauthorized: admin access required"),
    );

    // When a GET is made with otherwise-valid query params.
    const res = await GET(
      new Request(
        "http://test/admin/courses/c1/results-report/download?studentId=s1&testId=a",
      ),
      { params: Promise.resolve({ courseId: "c1" }) },
    );

    // Then the response is unauthorized and is not a PDF.
    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).not.toContain("application/pdf");
    expect(res.headers.get("content-disposition")).toBeNull();
  });

  it("returns the student's PDF attachment assembled from exactly the selected test IDs", async () => {
    // Given an admin session, an enrolled student, in-course tests, and an
    // assembler/renderer that produce a PDF.
    requireAdminSession.mockResolvedValueOnce({
      userId: "admin-1",
      school: TEST_SCHOOL,
    });
    isEnrolled.mockResolvedValue(true);
    getTest.mockResolvedValue({ id: "t", courseId: "c1", title: "T" });
    buildReport.mockResolvedValueOnce({
      student: {
        id: "s1",
        username: "alice",
        name: "Alice",
        storedName: "Alice",
      },
      tests: [],
    });
    renderResultsReportToBuffer.mockResolvedValueOnce(
      Buffer.from("%PDF-1.4 fake-pdf-bytes"),
    );

    // When the admin GETs with a studentId and two selected test IDs.
    const res = await GET(
      new Request(
        "http://test/admin/courses/c1/results-report/download?studentId=s1&testId=A&testId=B",
      ),
      { params: Promise.resolve({ courseId: "c1" }) },
    );

    // Then a non-empty PDF attachment is returned for exactly those test IDs.
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
    expect(buildReport).toHaveBeenCalledWith("s1", ["A", "B"]);
  });

  it.each([
    [
      "an accented name",
      "Nguyễn Thị Phương Đào",
      "Results report - Nguyen Thi Phuong Dao.pdf",
      "Results report - Nguyễn Thị Phương Đào.pdf",
    ],
    [
      "characters that break a header or a file name",
      'O\'Neil "Bi"/\r\nX: (9A)',
      "Results report - O'Neil Bi X (9A).pdf",
      "Results report - O'Neil Bi X (9A).pdf",
    ],
    [
      "a name with no Latin letters",
      "李小龙",
      "Results report.pdf",
      "Results report - 李小龙.pdf",
    ],
  ])(
    "names the file after a student with %s",
    async (_case, storedName, plainName, fullName) => {
      // Given an enrolled student with that typed name
      requireAdminSession.mockResolvedValueOnce({
        userId: "admin-1",
        school: TEST_SCHOOL,
      });
      isEnrolled.mockResolvedValueOnce(true);
      getTest.mockResolvedValueOnce({ id: "A", courseId: "c1", title: "T" });
      buildReport.mockResolvedValueOnce({
        student: { id: "s1", username: "s1", name: "Nickname", storedName },
        tests: [],
      });
      renderResultsReportToBuffer.mockResolvedValueOnce(Buffer.from("%PDF-"));

      // When the admin downloads the report
      const res = await GET(
        new Request(
          "http://test/admin/courses/c1/results-report/download?studentId=s1&testId=A",
        ),
        { params: Promise.resolve({ courseId: "c1" }) },
      );

      // Then the header has a plain-letter name for old browsers and the encoded full name for the rest
      const header = res.headers.get("content-disposition") ?? "";
      const [, plain, encoded] =
        header.match(
          /^attachment; filename="([^"]*)"(?:; filename\*=UTF-8''([\w%.~-]+))?$/,
        ) ?? [];
      expect(plain).toBe(plainName);
      expect(decodeURIComponent(encoded ?? "")).toBe(fullName);
    },
  );

  it("rejects an admin request that is missing the studentId with a non-PDF 400", async () => {
    // Given an admin session but a query with no studentId (route is directly
    // reachable despite the UI hard-block).
    requireAdminSession.mockResolvedValueOnce({
      userId: "admin-1",
      school: TEST_SCHOOL,
    });
    buildReport.mockClear();

    // When the admin GETs without a studentId.
    const res = await GET(
      new Request(
        "http://test/admin/courses/c1/results-report/download?testId=A",
      ),
      { params: Promise.resolve({ courseId: "c1" }) },
    );

    // Then the request is rejected with 400 and no report is assembled.
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).not.toContain("application/pdf");
    expect(buildReport).not.toHaveBeenCalled();
  });

  it("rejects an admin request for a student not enrolled in the course with a non-PDF 403", async () => {
    // Given an admin session but the requested student is not enrolled here.
    requireAdminSession.mockResolvedValueOnce({
      userId: "admin-1",
      school: TEST_SCHOOL,
    });
    isEnrolled.mockResolvedValueOnce(false);
    buildReport.mockClear();

    // When the admin GETs for that student in this course.
    const res = await GET(
      new Request(
        "http://test/admin/courses/c1/results-report/download?studentId=s1&testId=A",
      ),
      { params: Promise.resolve({ courseId: "c1" }) },
    );

    // Then it is forbidden and no report is assembled.
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).not.toContain("application/pdf");
    expect(buildReport).not.toHaveBeenCalled();
    expect(isEnrolled).toHaveBeenCalledWith("c1", "s1");
  });

  it("rejects an admin request when a selected test does not belong to the course with a non-PDF 404", async () => {
    // Given an admin session, an enrolled student, but a test from another course.
    requireAdminSession.mockResolvedValueOnce({
      userId: "admin-1",
      school: TEST_SCHOOL,
    });
    isEnrolled.mockResolvedValueOnce(true);
    getTest.mockReset();
    getTest.mockResolvedValueOnce({ id: "A", courseId: "other", title: "T" });
    buildReport.mockClear();

    // When the admin GETs with that cross-course test selected.
    const res = await GET(
      new Request(
        "http://test/admin/courses/c1/results-report/download?studentId=s1&testId=A",
      ),
      { params: Promise.resolve({ courseId: "c1" }) },
    );

    // Then it is not found and no report is assembled.
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).not.toContain("application/pdf");
    expect(buildReport).not.toHaveBeenCalled();
  });
});
