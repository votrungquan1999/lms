import {
  CourseJoinRequestService,
  JoinRequestStatus,
} from "src/lib/course-join-request-service";
import { CourseService } from "src/lib/course-service";
import { SchoolDirectory } from "src/lib/school-directory";
import { StudentService } from "src/lib/student-service";
import { TEST_SCHOOL_ID, withTestDb } from "src/tests/create-test-db";
import { describe, expect, it } from "vitest";

const dbIt = withTestDb(it);

/**
 * Feature: a join-link lookup never matches a course with no active link
 * As the school
 * I want an empty, null, or undefined token to never resolve to a course
 * So that the public join page can never be used to enumerate courses via
 * the Mongo driver's undefined -> null serialization (D41)
 */
describe("Feature: a join-link lookup never matches a course with no active link", () => {
  dbIt(
    "returns null for an empty, null, or undefined token even though a course has a null invite token",
    async ({ db }) => {
      // Given a course with no active join link (createCourse defaults
      // inviteToken to null — D41's exact danger case) and a second course
      // with a live token, so an operator object like { $ne: null } has a
      // real course to leak if the query-level guard is missing
      const courseService = new CourseService(db, TEST_SCHOOL_ID);
      await courseService.createCourse({
        title: "Algorithms",
        description: "",
        createdBy: "admin-1",
      });
      const liveCourse = await courseService.createCourse({
        title: "Live-Link Course",
        description: "",
        createdBy: "admin-1",
      });
      await courseService.getOrCreateInviteToken(liveCourse.id);
      const schoolDirectory = new SchoolDirectory(db);

      // When looking it up with the values a missing/renamed form field
      // yields (formData.get returns null; a bare `never` cast models that
      // for the empty/undefined cases TypeScript would otherwise reject)
      // Then none of them resolve to the null-token course
      expect(await schoolDirectory.findCourseByInviteToken("")).toBeNull();
      expect(
        await schoolDirectory.findCourseByInviteToken(null as never),
      ).toBeNull();
      expect(
        await schoolDirectory.findCourseByInviteToken(undefined as never),
      ).toBeNull();

      // Truthy, so the falsy short-circuit lets it past — only the $eq/$type
      // filter stops an operator object from matching the live-token course.
      expect(
        await schoolDirectory.findCourseByInviteToken({ $ne: null } as never),
      ).toBeNull();
    },
  );
});

/**
 * Feature: an invite link names its course's school, whichever school it is
 * As a visitor opening an invite link with no session
 * I want the link to resolve to its course and that course's school
 * So that I join the right school even though no one is signed in
 */
describe("Feature: an invite link names its course's school, whichever school it is", () => {
  dbIt(
    "resolves each school's invite token to its own course and school",
    async ({ db }) => {
      const defaultSchoolCourses = new CourseService(db, TEST_SCHOOL_ID);
      const otherSchoolCourses = new CourseService(db, "school-b");
      const defaultCourse = await defaultSchoolCourses.createCourse({
        title: "Default School Course",
        description: "",
        createdBy: "admin-a",
      });
      const otherCourse = await otherSchoolCourses.createCourse({
        title: "School B Course",
        description: "",
        createdBy: "admin-b",
      });
      const defaultToken = await defaultSchoolCourses.getOrCreateInviteToken(
        defaultCourse.id,
      );
      const otherToken = await otherSchoolCourses.getOrCreateInviteToken(
        otherCourse.id,
      );
      const schoolDirectory = new SchoolDirectory(db);

      const defaultInvite =
        await schoolDirectory.findCourseByInviteToken(defaultToken);
      const otherInvite =
        await schoolDirectory.findCourseByInviteToken(otherToken);

      expect(defaultInvite).toMatchObject({
        course: { id: defaultCourse.id },
        schoolId: TEST_SCHOOL_ID,
      });
      expect(otherInvite).toMatchObject({
        course: { id: otherCourse.id },
        schoolId: "school-b",
      });
    },
  );
});

/**
 * Feature: a username resolves to its student, whichever school they are in
 * As a student signing in with no school named
 * I want my username to find my profile in my own school
 * So that sign-in and registration checks see every school's usernames
 */
describe("Feature: a username resolves to its student, whichever school they are in", () => {
  dbIt("finds a student of either school by username", async ({ db }) => {
    await new StudentService(db, TEST_SCHOOL_ID).createStudentDocument({
      authUserId: "auth-a",
      username: "ada",
      name: "Ada",
      createdBy: "admin-a",
    });
    await new StudentService(db, "school-b").createStudentDocument({
      authUserId: "auth-b",
      username: "bea",
      name: "Bea",
      createdBy: "admin-b",
    });
    const schoolDirectory = new SchoolDirectory(db);

    expect(await schoolDirectory.findByUsername("ada")).toMatchObject({
      name: "Ada",
      schoolIds: [TEST_SCHOOL_ID],
    });
    expect(await schoolDirectory.findByUsername("bea")).toMatchObject({
      name: "Bea",
      schoolIds: ["school-b"],
    });
  });
});

/**
 * Feature: students resolve by id, whichever school they are in
 * As the join-request queue
 * I want a school's requesters found even when they belong to another school
 * So that a student asking to join a second school shows up by name
 */
describe("Feature: students resolve by id, whichever school they are in", () => {
  dbIt(
    "finds students of any school by id and skips unknown ids",
    async ({ db }) => {
      const ada = await new StudentService(
        db,
        TEST_SCHOOL_ID,
      ).createStudentDocument({
        authUserId: "auth-a",
        username: "ada",
        name: "Ada",
        createdBy: "admin-a",
      });
      const bea = await new StudentService(
        db,
        "school-b",
      ).createStudentDocument({
        authUserId: "auth-b",
        username: "bea",
        name: "Bea",
        createdBy: "admin-b",
      });
      const schoolDirectory = new SchoolDirectory(db);

      const found = await schoolDirectory.findStudentsByIds([
        ada.id,
        bea.id,
        "unknown-id",
      ]);

      expect(found.map((student) => student.name).sort()).toEqual([
        "Ada",
        "Bea",
      ]);
      expect(await schoolDirectory.findStudentsByIds([])).toEqual([]);
    },
  );
});

/**
 * Feature: a student's waiting requests name their course in every school
 * As a student who asked to join a course in another school
 * I want my home to know which course each request is for
 * So that it is not forgotten just because I am active in a different school
 */
describe("Feature: a student's waiting requests name their course in every school", () => {
  dbIt(
    "lists only this student's Pending requests with a live course they are not in, newest first, across schools",
    async ({ db }) => {
      const schoolDirectory = new SchoolDirectory(db);
      const requests = (schoolId: string) =>
        new CourseJoinRequestService(db, schoolId);
      const makeCourse = (schoolId: string, title: string) =>
        new CourseService(db, schoolId).createCourse({
          title,
          description: "",
          createdBy: "admin",
        });
      const student = await new StudentService(
        db,
        TEST_SCHOOL_ID,
      ).createStudentDocument({
        authUserId: "auth-1",
        username: "student-1",
        name: "Student One",
        createdBy: "self-signup",
      });
      const algebra = await makeCourse(TEST_SCHOOL_ID, "Algebra");
      const geometry = await makeCourse("school-b", "Geometry");
      const rejected = await makeCourse("school-c", "Rejected course");
      const enrolled = await makeCourse(TEST_SCHOOL_ID, "Already in");
      const deleted = await makeCourse(TEST_SCHOOL_ID, "Deleted course");
      const othersCourse = await makeCourse("school-b", "Someone else's");
      const requestFor = (
        schoolId: string,
        courseId: string,
        id = student.id,
      ) => requests(schoolId).createRequest({ courseId, studentId: id });
      const algebraRequest = await requestFor(TEST_SCHOOL_ID, algebra.id);
      const geometryRequest = await requestFor("school-b", geometry.id);
      const rejectedRequest = await requestFor("school-c", rejected.id);
      await requestFor(TEST_SCHOOL_ID, enrolled.id);
      await requestFor(TEST_SCHOOL_ID, deleted.id);
      await requestFor("school-b", othersCourse.id, "student-2");
      await db
        .collection("course_join_request")
        .updateOne(
          { id: rejectedRequest.id },
          { $set: { status: JoinRequestStatus.Rejected } },
        );
      await db.collection("enrollment").insertOne({
        id: "enr-1",
        courseId: enrolled.id,
        studentId: student.id,
      });
      await db.collection("course").deleteOne({ id: deleted.id });
      const requestedAt = (id: string, at: string) =>
        db
          .collection("course_join_request")
          .updateOne({ id }, { $set: { requestedAt: new Date(at) } });
      await requestedAt(algebraRequest.id, "2026-01-01T00:00:00Z");
      await requestedAt(geometryRequest.id, "2026-02-01T00:00:00Z");

      expect(
        await schoolDirectory.listPendingJoinRequestsForStudent(student.id),
      ).toEqual([
        { requestId: geometryRequest.id, courseTitle: "Geometry" },
        { requestId: algebraRequest.id, courseTitle: "Algebra" },
      ]);
      expect(
        await schoolDirectory.listPendingJoinRequestsForStudent("nobody"),
      ).toEqual([]);
    },
  );
});

describe("Feature: waiting requests made at the same moment keep a fixed order", () => {
  dbIt(
    "lists requests with equal requestedAt by id, highest first",
    async ({ db }) => {
      // Given two pending requests with the very same requestedAt
      const student = await new StudentService(
        db,
        TEST_SCHOOL_ID,
      ).createStudentDocument({
        authUserId: "auth-1",
        username: "student-1",
        name: "Student One",
        createdBy: "self-signup",
      });
      const courses = new CourseService(db, TEST_SCHOOL_ID);
      const requests = new CourseJoinRequestService(db, TEST_SCHOOL_ID);
      const sameInstant = new Date("2026-03-01T00:00:00Z");
      const requestIds: string[] = [];
      for (const title of ["Alpha", "Beta"]) {
        const course = await courses.createCourse({
          title,
          description: "",
          createdBy: "admin",
        });
        const request = await requests.createRequest({
          courseId: course.id,
          studentId: student.id,
        });
        await db
          .collection("course_join_request")
          .updateOne(
            { id: request.id },
            { $set: { requestedAt: sameInstant } },
          );
        requestIds.push(request.id);
      }

      // When the student's waiting requests are listed
      const listed = await new SchoolDirectory(
        db,
      ).listPendingJoinRequestsForStudent(student.id);

      // Then the one with the higher id comes first
      expect(listed.map((r) => r.requestId)).toEqual(
        [...requestIds].sort().reverse(),
      );
    },
  );
});

/**
 * Feature: the batch username check sees every school's usernames
 * Supports the bulk-import preview ("already-exists") and confirm re-validation.
 */
describe("Feature: SchoolDirectory.findExistingUsernames", () => {
  dbIt(
    "returns only the usernames already taken, in any school",
    async ({ db }) => {
      // Given two existing students, one in another school
      const students = new StudentService(db, TEST_SCHOOL_ID);
      await students.createStudentDocument({
        authUserId: "auth-1",
        username: "alice",
        name: "Alice",
        createdBy: "admin",
      });
      await new StudentService(db, "school-b").createStudentDocument({
        authUserId: "auth-2",
        username: "bob",
        name: "Bob",
        createdBy: "admin",
      });

      // When checking a mix of existing and new usernames
      const existing = await new SchoolDirectory(db).findExistingUsernames([
        "alice",
        "charlie",
        "bob",
      ]);

      // Then only the existing ones come back (order-independent)
      expect(existing.sort()).toEqual(["alice", "bob"]);
    },
  );

  dbIt(
    "returns an empty array when none of the usernames exist",
    async ({ db }) => {
      // Given an existing student
      const students = new StudentService(db, TEST_SCHOOL_ID);
      await students.createStudentDocument({
        authUserId: "auth-1",
        username: "alice",
        name: "Alice",
        createdBy: "admin",
      });

      // When checking a non-empty list of all-new usernames
      const existing = await new SchoolDirectory(db).findExistingUsernames([
        "charlie",
        "dave",
      ]);

      // Then nothing comes back
      expect(existing).toEqual([]);
    },
  );

  dbIt("returns an empty array for empty input", async ({ db }) => {
    // Given a student exists
    const students = new StudentService(db, TEST_SCHOOL_ID);
    await students.createStudentDocument({
      authUserId: "auth-1",
      username: "alice",
      name: "Alice",
      createdBy: "admin",
    });

    // When checking an empty list
    const existing = await new SchoolDirectory(db).findExistingUsernames([]);

    // Then nothing comes back
    expect(existing).toEqual([]);
  });
});

/**
 * Feature: the join flows resolve an invite to a course that has a school
 * As a visitor opening an invite link
 * I want a link to a course no school owns yet to look like any invalid link
 * So that no join step has to remember the "no school" check
 */
describe("Feature: the join flows resolve an invite to a course that has a school", () => {
  dbIt(
    "returns the course and school for an assigned course, and null for an unassigned or unknown token",
    async ({ db }) => {
      const courses = new CourseService(db, TEST_SCHOOL_ID);
      const assigned = await courses.createCourse({
        title: "Assigned",
        description: "",
        createdBy: "admin-1",
      });
      const assignedToken = await courses.getOrCreateInviteToken(assigned.id);
      // A legacy course no school owns yet, with a live link.
      await db.collection("course").insertOne({
        id: "unassigned-course",
        title: "Unassigned",
        description: "",
        inviteToken: "unassigned-token",
        schoolId: null,
        createdAt: new Date(),
        createdBy: "admin-1",
        updatedAt: null,
        updatedBy: null,
        deletedAt: null,
        deletedBy: null,
      });
      const schoolDirectory = new SchoolDirectory(db);

      expect(
        await schoolDirectory.findAssignedInviteCourse(assignedToken),
      ).toMatchObject({
        course: { id: assigned.id },
        schoolId: TEST_SCHOOL_ID,
      });
      expect(
        await schoolDirectory.findAssignedInviteCourse("unassigned-token"),
      ).toBeNull();
      expect(
        await schoolDirectory.findAssignedInviteCourse("no-such-token"),
      ).toBeNull();
    },
  );
});

/**
 * Feature: sign-in accounts resolve to "has a student profile", whichever school the student is in
 * As the user-roles page
 * I want one lookup for a page of accounts
 * So that a student's account is never offered the admin role
 */
describe("Feature: sign-in accounts resolve to whether they have a student profile", () => {
  dbIt(
    "returns only the accounts that have a student profile, across schools",
    async ({ db }) => {
      // Given: students in two schools, and an account with no student
      await new StudentService(db, TEST_SCHOOL_ID).createStudentDocument({
        authUserId: "auth-ada",
        username: "ada",
        name: "Ada",
        createdBy: "admin-1",
      });
      await new StudentService(db, "school-b").createStudentDocument({
        authUserId: "auth-bea",
        username: "bea",
        name: "Bea",
        createdBy: "admin-1",
      });
      const directory = new SchoolDirectory(db);

      // When / Then: only the accounts with a profile come back
      expect(
        (
          await directory.findAuthUserIdsWithStudentProfile([
            "auth-ada",
            "auth-bea",
            "auth-none",
          ])
        ).sort(),
      ).toEqual(["auth-ada", "auth-bea"]);
      expect(await directory.findAuthUserIdsWithStudentProfile([])).toEqual([]);
    },
  );
});
