import type { Collection, Db } from "mongodb";
import {
  type CourseJoinRequestDocument,
  JoinRequestStatus,
} from "./course-join-request-service";
import { type Course, type CourseDocument, toCourse } from "./course-service";
import type { EnrollmentDocument } from "./enrollment-service";
import {
  type Student,
  type StudentDocument,
  toStudent,
} from "./student-service";

/**
 * A course found by its invite token, with the school it belongs to. `null`
 * school means the course is not yet assigned, which callers treat as an
 * invalid invite.
 */
export interface InviteCourse {
  course: Course;
  schoolId: string | null;
}

/** An invite course known to belong to a school. */
export interface AssignedInviteCourse {
  course: Course;
  schoolId: string;
}

/** A pending join request as the student's home names it. */
export interface PendingJoinRequestNotice {
  requestId: string;
  courseTitle: string;
}

/**
 * SchoolDirectory — the lookups that must see every school: invite links
 * (no session to take a school from), and student usernames and sign-in
 * accounts, which are unique across all schools.
 * Never used to list or change a school's records.
 */
export class SchoolDirectory {
  private readonly courses: Collection<CourseDocument>;
  private readonly students: Collection<StudentDocument>;
  private readonly joinRequests: Collection<CourseJoinRequestDocument>;
  private readonly enrollments: Collection<EnrollmentDocument>;

  constructor(db: Db) {
    this.courses = db.collection<CourseDocument>("course");
    this.students = db.collection<StudentDocument>("student");
    this.joinRequests = db.collection<CourseJoinRequestDocument>(
      "course_join_request",
    );
    this.enrollments = db.collection<EnrollmentDocument>("enrollment");
  }

  /**
   * Looks up a course by its invite token, across every school. A falsy
   * token returns null before any query runs, and the query itself requires
   * a string match — the Mongo driver serializes `undefined` to `null` (no
   * `ignoreUndefined` on the client), and `{ inviteToken: null }` alone
   * would match every course with no active link.
   * @param token - The invite token from the join URL.
   * @returns The course and its school, or null when no course has it.
   */
  async findCourseByInviteToken(token: string): Promise<InviteCourse | null> {
    if (!token) {
      return null;
    }
    const doc = await this.courses.findOne({
      inviteToken: { $eq: token, $type: "string" },
    });
    if (!doc) {
      return null;
    }
    return { course: toCourse(doc), schoolId: doc.schoolId ?? null };
  }

  /**
   * Like `findCourseByInviteToken`, but a course with no school folds into
   * "not found" — the join flows treat both as an invalid invite.
   * @param token - The invite token from the join URL.
   * @returns The course and its school, or null.
   */
  async findAssignedInviteCourse(
    token: string,
  ): Promise<AssignedInviteCourse | null> {
    const invite = await this.findCourseByInviteToken(token);
    if (!invite?.schoolId) {
      return null;
    }
    return { course: invite.course, schoolId: invite.schoolId };
  }

  /**
   * Finds the sign-in account behind a student profile, in any school.
   * @param studentId - The student's id.
   * @returns The Better Auth user id, or null when no such student exists.
   */
  async findAuthUserIdByStudentId(studentId: string): Promise<string | null> {
    const doc = await this.students.findOne({ id: studentId });
    return doc?.authUserId ?? null;
  }

  /**
   * Finds a student by username, in any school.
   * @param username - The exact (case-sensitive) username.
   * @returns The student, or null when no school has that username.
   */
  async findByUsername(username: string): Promise<Student | null> {
    const doc = await this.students.findOne({ username });
    if (!doc) {
      return null;
    }
    return toStudent(doc);
  }

  /**
   * Finds a student by their Better Auth user ID, in any school.
   * @param authUserId - The Better Auth user id.
   * @returns The student, or null when the account has no student profile.
   */
  async findByAuthUserId(authUserId: string): Promise<Student | null> {
    const doc = await this.students.findOne({ authUserId });
    if (!doc) {
      return null;
    }
    return toStudent(doc);
  }

  /**
   * Returns the subset of the given usernames already taken in any school,
   * using a single `$in` query.
   * @param usernames - Candidate usernames to check.
   * @returns The usernames that are already taken (empty if none / no input).
   */
  async findExistingUsernames(usernames: string[]): Promise<string[]> {
    if (usernames.length === 0) return [];
    const docs = await this.students
      .find({ username: { $in: usernames } })
      .toArray();
    return docs.map((doc) => doc.username);
  }

  /**
   * Returns which of the given sign-in account ids have a student profile, in
   * any school.
   * @param authUserIds - Better Auth user ids; empty input returns `[]` without a query.
   * @returns The ids that have a student profile; unknown ids are absent.
   */
  async findAuthUserIdsWithStudentProfile(
    authUserIds: string[],
  ): Promise<string[]> {
    if (authUserIds.length === 0) return [];
    const docs = await this.students
      .find({ authUserId: { $in: authUserIds } })
      .project<{ authUserId: string }>({ authUserId: 1, _id: 0 })
      .toArray();
    return docs.map((doc) => doc.authUserId);
  }

  /**
   * Finds students by id, in any school. Safe only when fed ids taken from one
   * school's own join requests: handed arbitrary ids it would return students
   * of every school.
   * @param ids - Student ids; empty input returns `[]` without a query.
   * @returns The students found; unknown ids are simply absent.
   */
  async findStudentsByIds(ids: string[]): Promise<Student[]> {
    if (ids.length === 0) return [];
    const docs = await this.students.find({ id: { $in: ids } }).toArray();
    return docs.map(toStudent);
  }

  /**
   * Lists a student's Pending join requests in every school, newest first,
   * with only the course title. Feed it only the signed-in student's own id.
   * @param studentId - The student's domain id.
   * @returns One entry per request; a request whose course is gone, or that
   * the student is already enrolled in, is left out.
   */
  async listPendingJoinRequestsForStudent(
    studentId: string,
  ): Promise<PendingJoinRequestNotice[]> {
    // Newest first; id breaks ties so equal timestamps keep one order
    const requests = await this.joinRequests
      .find({ studentId, status: JoinRequestStatus.Pending })
      .sort({ requestedAt: -1, id: -1 })
      .toArray();
    if (requests.length === 0) return [];
    const courseIds = requests.map((request) => request.courseId);
    const courses = await this.courses
      .find({ id: { $in: courseIds } })
      .project<{ id: string; title: string }>({ id: 1, title: 1, _id: 0 })
      .toArray();
    const titleById = new Map(courses.map((c) => [c.id, c.title]));
    // An admin enrolling the student directly never resolves the request
    const enrolments = await this.enrollments
      .find({ studentId, courseId: { $in: courseIds } })
      .project<{ courseId: string }>({ courseId: 1, _id: 0 })
      .toArray();
    const enrolledIds = new Set(enrolments.map((e) => e.courseId));
    return requests.flatMap((request) => {
      const courseTitle = titleById.get(request.courseId);
      if (courseTitle === undefined || enrolledIds.has(request.courseId)) {
        return [];
      }
      return [{ requestId: request.id, courseTitle }];
    });
  }
}
