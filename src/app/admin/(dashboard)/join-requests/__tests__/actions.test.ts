import { revalidatePath } from "next/cache";
import { JoinRequestStatus } from "src/lib/course-join-request-service";
import { SignedOutError } from "src/lib/signed-out";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

const requireAdminSession = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireAdminSession })),
}));

import { TEST_SCHOOL } from "src/tests/create-test-db";
import { approveJoinRequestAction, rejectJoinRequestAction } from "../actions";

beforeEach(async () => {
  await setupTestDb();
  requireAdminSession.mockResolvedValue({
    userId: "admin-1",
    role: "admin",
    school: TEST_SCHOOL,
  });
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/**
 * Feature: Approve a course join request
 * As an admin
 * I want approving a waiting request to enroll the student
 * So that the queue action is the moment a waiting student actually gets
 * into the course
 */
describe("Feature: Approve a course join request", () => {
  it("enrolls the student in the course and marks the request approved", async () => {
    const {
      courseService,
      studentService,
      courseJoinRequestService,
      enrollmentService,
    } = getTestServices();

    // Given a pending join request
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const student = await studentService.createStudentDocument({
      authUserId: "auth-1",
      username: "student-1",
      name: "Student One",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin approves it
    const state = await approveJoinRequestAction(null, formData);

    // Then the student is enrolled and the request is marked approved
    expect(state.success).toBe(true);
    expect(await enrollmentService.isEnrolled(course.id, student.id)).toBe(
      true,
    );
    const updated = await courseJoinRequestService.getRequest(request.id);
    expect(updated?.status).toBe(JoinRequestStatus.Approved);
    // Audit trail: who resolved it and when
    expect(updated?.resolvedAt).toBeInstanceOf(Date);
    expect(updated?.resolvedBy).toBe("admin-1");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/join-requests");
    expect(revalidatePath).toHaveBeenCalledWith(
      `/admin/courses/${course.id}/students`,
    );
  });

  it("brings a student of another school into this school and the course", async () => {
    const { courseService, courseJoinRequestService, enrollmentService } =
      getTestServices();

    // Given a pending request in this school from a student who belongs only to School B
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const otherSchool = await addTestSchool("School B");
    const visitor = await getTestServices(
      otherSchool.id,
    ).studentService.createStudentDocument({
      authUserId: "auth-visitor",
      username: "visitor",
      name: "Visitor",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: visitor.id,
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin of this school approves it
    const state = await approveJoinRequestAction(null, formData);

    // Then the student is enrolled, belongs to both schools, and the request is approved
    expect(state.success).toBe(true);
    expect(await enrollmentService.isEnrolled(course.id, visitor.id)).toBe(
      true,
    );
    const { studentService } = getTestServices(otherSchool.id);
    const [updated] = await studentService.findByIds([visitor.id]);
    expect([...updated.schoolIds].sort()).toEqual(
      [otherSchool.id, TEST_SCHOOL.id].sort(),
    );
    const after = await courseJoinRequestService.getRequest(request.id);
    expect(after?.status).toBe(JoinRequestStatus.Approved);
  });

  it("refuses a request whose student no longer exists and leaves it pending", async () => {
    const { courseService, courseJoinRequestService, enrollmentService } =
      getTestServices();

    // Given a pending request naming a student id that no longer exists
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: "deleted-student",
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin approves it
    const state = await approveJoinRequestAction(null, formData);

    // Then it is refused and the request stays pending
    expect(state).toEqual({ success: false, message: "Student not found" });
    expect(
      await enrollmentService.isEnrolled(course.id, "deleted-student"),
    ).toBe(false);
    const after = await courseJoinRequestService.getRequest(request.id);
    expect(after?.status).toBe(JoinRequestStatus.Pending);
  });

  it("finishes a half-done approval of another school's student: school and enrolment both land on the retry", async () => {
    const { courseService, courseJoinRequestService, enrollmentService } =
      getTestServices();

    // Given a request that was claimed (Approved) before the crash, with the
    // student not yet added to this school or enrolled
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const otherSchool = await addTestSchool("School B");
    const visitor = await getTestServices(
      otherSchool.id,
    ).studentService.createStudentDocument({
      authUserId: "auth-visitor",
      username: "visitor",
      name: "Visitor",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: visitor.id,
    });
    await courseJoinRequestService.approve(request.id, "admin-1");

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin approves it again
    const state = await approveJoinRequestAction(null, formData);

    // Then the student is in this school and the course
    expect(state.success).toBe(true);
    expect(await enrollmentService.isEnrolled(course.id, visitor.id)).toBe(
      true,
    );
    const [updated] = await getTestServices().studentService.findByIds([
      visitor.id,
    ]);
    expect(updated.schoolIds).toContain(TEST_SCHOOL.id);
  });

  it("refuses a non-admin caller and enrolls no one", async () => {
    const {
      courseService,
      studentService,
      courseJoinRequestService,
      enrollmentService,
    } = getTestServices();

    // Given a pending join request
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const student = await studentService.createStudentDocument({
      authUserId: "auth-2",
      username: "student-2",
      name: "Student Two",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When a non-admin (or unauthenticated) caller tries to approve it —
    // requireAdminSession throws identically for both cases (auth-service.ts)
    requireAdminSession.mockRejectedValueOnce(new Error("not admin"));
    const state = await approveJoinRequestAction(null, formData);

    // Then it is refused, and nothing about the request or course changed
    expect(state.success).toBe(false);
    expect(await enrollmentService.isEnrolled(course.id, student.id)).toBe(
      false,
    );
    const unchanged = await courseJoinRequestService.getRequest(request.id);
    expect(unchanged?.status).toBe(JoinRequestStatus.Pending);
  });

  it("finishes an interrupted approval without enrolling the student twice", async () => {
    const {
      courseService,
      studentService,
      courseJoinRequestService,
      enrollmentService,
    } = getTestServices();

    // Given a pending join request
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const student = await studentService.createStudentDocument({
      authUserId: "auth-6",
      username: "student-6",
      name: "Student Six",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    // And the first approve attempt crashed after the enrollment write but
    // before the status write — the exact state a crash between the two
    // writes leaves behind, driven directly instead of killing a process
    await enrollmentService.enrollStudent(course.id, student.id, "admin-1");

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin approves the still-Pending request again
    const state = await approveJoinRequestAction(null, formData);

    // Then it converges: Approved, and still exactly one enrollment row
    expect(state.success).toBe(true);
    const updated = await courseJoinRequestService.getRequest(request.id);
    expect(updated?.status).toBe(JoinRequestStatus.Approved);
    const enrollments = (
      await enrollmentService.listEnrollmentsByStudent(student.id)
    ).filter((e) => e.courseId === course.id);
    expect(enrollments).toHaveLength(1);
  });

  it("refuses the loser of a concurrent approve/reject race and never leaves a rejected request enrolled", async () => {
    const {
      courseService,
      studentService,
      courseJoinRequestService,
      enrollmentService,
    } = getTestServices();

    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const student = await studentService.createStudentDocument({
      authUserId: "auth-7",
      username: "student-7",
      name: "Student Seven",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    const approveFormData = new FormData();
    approveFormData.set("requestId", request.id);
    const rejectFormData = new FormData();
    rejectFormData.set("requestId", request.id);

    // Admin B's reject lands right at the point Admin A's approve writes the
    // enrollment — the exact interleaving of the race. Forced
    // deterministically (no Promise.all, which this repo's testing rules
    // call flaky) by hooking the one write both admins' actions share.
    const originalEnrollStudent =
      enrollmentService.enrollStudent.bind(enrollmentService);
    vi.spyOn(enrollmentService, "enrollStudent").mockImplementationOnce(
      async (...args) => {
        await originalEnrollStudent(...args);
        await rejectJoinRequestAction(null, rejectFormData);
      },
    );

    await approveJoinRequestAction(null, approveFormData);

    // Whichever action wins, the two must never disagree: a Rejected row
    // with an active enrollment is a state the service forbids and nothing can fix.
    const finalRequest = await courseJoinRequestService.getRequest(request.id);
    const isEnrolled = await enrollmentService.isEnrolled(
      course.id,
      student.id,
    );
    expect(
      finalRequest?.status === JoinRequestStatus.Rejected && isEnrolled,
    ).toBe(false);
  });
});

/**
 * Feature: Reject a course join request
 * As an admin
 * I want rejecting a waiting request to take it off the waiting list
 * So that the queue reflects the decision, without enrolling the student or
 * touching the account they created
 */
describe("Feature: Reject a course join request", () => {
  it("marks the request rejected without enrolling the student, and the student's account still exists", async () => {
    const {
      courseService,
      studentService,
      courseJoinRequestService,
      enrollmentService,
    } = getTestServices();

    // Given a pending join request
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const student = await studentService.createStudentDocument({
      authUserId: "auth-3",
      username: "student-3",
      name: "Student Three",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin rejects it
    const state = await rejectJoinRequestAction(null, formData);

    // Then the request is marked rejected, no enrollment is created, and the
    // student's account survives — rejection has no delete path
    expect(state.success).toBe(true);
    const updated = await courseJoinRequestService.getRequest(request.id);
    expect(updated?.status).toBe(JoinRequestStatus.Rejected);
    // Audit trail: who resolved it and when
    expect(updated?.resolvedAt).toBeInstanceOf(Date);
    expect(updated?.resolvedBy).toBe("admin-1");
    expect(await enrollmentService.isEnrolled(course.id, student.id)).toBe(
      false,
    );
    expect(await studentService.findByIds([student.id])).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/join-requests");
    expect(revalidatePath).toHaveBeenCalledWith(
      `/admin/courses/${course.id}/students`,
    );
  });

  it("leaves another school's student out of this school", async () => {
    const { courseService, courseJoinRequestService, enrollmentService } =
      getTestServices();

    // Given a pending request from a student who belongs only to School B
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const otherSchool = await addTestSchool("School B");
    const visitor = await getTestServices(
      otherSchool.id,
    ).studentService.createStudentDocument({
      authUserId: "auth-visitor",
      username: "visitor",
      name: "Visitor",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: visitor.id,
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin of this school rejects it
    const state = await rejectJoinRequestAction(null, formData);

    // Then the student is neither enrolled nor added to this school
    expect(state.success).toBe(true);
    expect(await enrollmentService.isEnrolled(course.id, visitor.id)).toBe(
      false,
    );
    const [unchanged] = await getTestServices(
      otherSchool.id,
    ).studentService.findByIds([visitor.id]);
    expect(unchanged.schoolIds).toEqual([otherSchool.id]);
  });

  it("leaves an enrollment made through another path untouched", async () => {
    const {
      courseService,
      studentService,
      courseJoinRequestService,
      enrollmentService,
    } = getTestServices();

    // Given a student already enrolled by another path (e.g. hand-added by
    // an admin) who ALSO has a stale pending request for the same course
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const student = await studentService.createStudentDocument({
      authUserId: "auth-4",
      username: "student-4",
      name: "Student Four",
      createdBy: "self-signup",
    });
    await enrollmentService.enrollStudent(course.id, student.id, "admin-1");
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When an admin rejects the stale request
    const state = await rejectJoinRequestAction(null, formData);

    // Then the request is rejected, but the pre-existing enrollment survives
    // — a queue action must never silently revoke access granted elsewhere
    expect(state.success).toBe(true);
    const updated = await courseJoinRequestService.getRequest(request.id);
    expect(updated?.status).toBe(JoinRequestStatus.Rejected);
    expect(await enrollmentService.isEnrolled(course.id, student.id)).toBe(
      true,
    );
  });

  it("refuses a non-admin caller and changes nothing", async () => {
    const { courseService, studentService, courseJoinRequestService } =
      getTestServices();

    // Given a pending join request
    const course = await courseService.createCourse({
      title: "Algebra I",
      description: "",
      createdBy: "admin-1",
    });
    const student = await studentService.createStudentDocument({
      authUserId: "auth-5",
      username: "student-5",
      name: "Student Five",
      createdBy: "self-signup",
    });
    const request = await courseJoinRequestService.createRequest({
      courseId: course.id,
      studentId: student.id,
    });

    const formData = new FormData();
    formData.set("requestId", request.id);

    // When a non-admin (or unauthenticated) caller tries to reject it
    requireAdminSession.mockRejectedValueOnce(new Error("not admin"));
    const state = await rejectJoinRequestAction(null, formData);

    // Then it is refused, and the request is still waiting
    expect(state.success).toBe(false);
    const unchanged = await courseJoinRequestService.getRequest(request.id);
    expect(unchanged?.status).toBe(JoinRequestStatus.Pending);
  });
});

describe("Feature: acting after the login ended", () => {
  it.each([
    [
      "approveJoinRequestAction",
      approveJoinRequestAction,
      "approve the request",
    ],
    ["rejectJoinRequestAction", rejectJoinRequestAction, "reject the request"],
  ] as const)(
    "%s answers with the signed-out reply",
    async (_name, action, ending) => {
      requireAdminSession.mockRejectedValueOnce(new SignedOutError("admin"));

      const result = await action(null, new FormData());

      expect(result).toEqual({
        success: false,
        signedOut: true,
        message: `You were signed out. Sign in again to ${ending}.`,
      });
    },
  );
});
