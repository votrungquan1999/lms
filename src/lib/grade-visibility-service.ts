import type { TestService } from "./test-service";
import { TestStatus } from "./test-status-service";
import type { TestSubmissionService } from "./test-submission-service";

/** The test fields the reveal tiers read. */
interface ReleaseSettings {
  showGradeAfterSubmit?: boolean | null;
  gradesReleasedAt?: Date | null;
}

/**
 * Whether any one of the three reveal tiers opens a student's grades: show on
 * submit, a whole-test release, or a release to her alone.
 * @param test - The test's release settings.
 * @param submissionReleasedAt - When her hand-in was released to her alone.
 */
export function gradesOpenToStudent(
  test: ReleaseSettings,
  submissionReleasedAt: Date | null | undefined,
): boolean {
  return Boolean(
    test.showGradeAfterSubmit || test.gradesReleasedAt || submissionReleasedAt,
  );
}

/**
 * GradeVisibilityService — owns the cross-service decision of whether a
 * student's grades for a test should be visible to them.
 *
 * The three reveal tiers (any one opens the gate):
 *   1. `Test.showGradeAfterSubmit` (global per-test flag)
 *   2. `Test.gradesReleasedAt` (global per-test release timestamp)
 *   3. `activeSubmission.releasedAt` (per-student release timestamp on the
 *      submission row)
 *
 * Extracted from `GradeService` to avoid a singleton-construction cycle.
 *
 * **Lazy `TestSubmissionService` dependency:** `TestSubmissionService` already
 * depends on `GradeService` (for `autoGradeTest` on submit), and `GradeService`
 * now depends on this service — so if we held an *instance* of
 * `TestSubmissionService` here the singleton init order would be cyclic. The
 * constructor instead takes a thunk that resolves the service on demand. By
 * the time `canRevealGrades` is called, `GradeService` is already cached, so
 * the thunk can construct `TestSubmissionService` safely:
 *
 *   getGradeService           → getGradeVisibilityService  (eager)
 *   getGradeVisibilityService → getTestService             (eager)
 *                              + getTestSubmissionService  (deferred via thunk)
 *   getTestSubmissionService  → getGradeService            (cached by now)
 */
export class GradeVisibilityService {
  constructor(
    private readonly testService: TestService,
    private readonly resolveTestSubmissionService: () => Promise<TestSubmissionService>,
  ) {}

  /**
   * Returns true iff the test is in the Graded status AND any one of the
   * three reveal tiers is satisfied for this student.
   */
  async canRevealGrades(
    testId: string,
    studentId: string,
    testStatus: TestStatus,
  ): Promise<boolean> {
    if (testStatus !== TestStatus.Graded) return false;
    const test = await this.testService.getTest(testId);
    if (!test) return false;
    if (gradesOpenToStudent(test, null)) return true;
    const testSubmissionService = await this.resolveTestSubmissionService();
    const active = await testSubmissionService.getActiveSubmission(
      testId,
      studentId,
    );
    return gradesOpenToStudent(test, active?.releasedAt);
  }

  /**
   * The single student-facing status rule: a Graded test reads as Submitted
   * to the student until `canRevealGrades` opens. Every other status passes
   * through unchanged. For display only — grade lookups take the raw status.
   */
  async getStudentFacingStatus(
    testId: string,
    studentId: string,
    rawStatus: TestStatus,
  ): Promise<TestStatus> {
    if (rawStatus !== TestStatus.Graded) return rawStatus;
    const visible = await this.canRevealGrades(testId, studentId, rawStatus);
    return visible ? TestStatus.Graded : TestStatus.Submitted;
  }
}
