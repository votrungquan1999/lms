import type { Collection, Db } from "mongodb";
import type { GradingCountService } from "./grading-count-service";
import type { TestService } from "./test-service";
import { TestStatus } from "./test-status-service";

/** The hand-in a redo redoes, as the student's lists read it when the redo was requested; release is left out because it stays live. */
export interface HeldHandIn {
  submittedAt: Date;
  /** Submitted or Graded. */
  status: TestStatus;
  /** The score out of 100; null unless Graded. */
  score: number | null;
}

/**
 * A redo request document stored in the `redo_request` collection.
 * One active request per (testId, studentId) at a time.
 * active = resolvedAt is null
 * resolved = resolvedAt is set (student resubmitted)
 */
export interface RedoRequestDocument {
  id: string;
  testId: string;
  studentId: string;
  requestedBy: string;
  requestedAt: Date;
  resolvedAt: Date | null;
  /** The hand-in being redone; null when there was none, absent on requests made before it was saved. */
  held?: HeldHandIn | null;
}

/**
 * Client-facing redo request interface.
 */
export interface RedoRequest {
  id: string;
  testId: string;
  studentId: string;
  requestedBy: string;
  requestedAt: Date;
  resolvedAt: Date | null;
}

/**
 * RedoRequestService — manages the `redo_request` collection.
 *
 * Flow:
 *   1. Admin calls requestRedo(testId, studentId, requestedBy)
 *      → creates a new document with resolvedAt = null
 *   2. Student's test page reads getActiveRedoRequest(testId, studentId)
 *      → shows "redo required" banner when non-null
 *   3. Student resubmits → resolveRedoRequest(testId, studentId)
 *      → sets resolvedAt = now → banner disappears
 */
export class RedoRequestService {
  private readonly redoRequests: Collection<RedoRequestDocument>;

  constructor(
    db: Db,
    private readonly testService: TestService,
    private readonly gradingCountService: GradingCountService,
  ) {
    this.redoRequests = db.collection<RedoRequestDocument>("redo_request");
  }

  /**
   * Creates a new active redo request for the given (testId, studentId) pair.
   * Every call inserts a new request, so a student can hold several active ones; resolving clears them all.
   * Saves the hand-in being redone on the request, so the student's lists keep it as it is now;
   * a request over one still open keeps that one's, since the same hand-in is being redone.
   * Rejects for a practice test: redo reopens a graded test for
   * revision, and a practice test has no grades to redo against.
   * @throws "Test not found" when the test isn't this school's.
   */
  async requestRedo(
    testId: string,
    studentId: string,
    requestedBy: string,
  ): Promise<RedoRequest> {
    const test = await this.testService.requireTest(testId);
    if (test.isPractice) {
      throw new Error("Cannot request a redo on a practice test");
    }

    const doc: RedoRequestDocument = {
      id: crypto.randomUUID(),
      testId,
      studentId,
      requestedBy,
      requestedAt: new Date(),
      resolvedAt: null,
      held: await this.handInToHold(testId, test.courseId, studentId),
    };
    await this.redoRequests.insertOne(doc);
    return this.toRedoRequest(doc);
  }

  /**
   * Returns the most recent active (unresolved) redo request for a student on a test.
   * Returns null if no active request exists.
   */
  async getActiveRedoRequest(
    testId: string,
    studentId: string,
  ): Promise<RedoRequest | null> {
    const doc = await this.redoRequests.findOne(
      { testId, studentId, resolvedAt: null },
      { sort: { requestedAt: -1 } },
    );
    return doc ? this.toRedoRequest(doc) : null;
  }

  /**
   * Marks all active redo requests for (testId, studentId) as resolved.
   * Called when the student resubmits the test.
   * No-op if there is no active request.
   * @throws "Test not found" when the test isn't this school's.
   */
  async resolveRedoRequest(testId: string, studentId: string): Promise<void> {
    await this.testService.requireTest(testId);
    await this.redoRequests.updateMany(
      { testId, studentId, resolvedAt: null },
      { $set: { resolvedAt: new Date() } },
    );
  }

  /**
   * Atomically resolves the active redo request so exactly one concurrent
   * caller wins it; any further active rows are resolved with it.
   * @returns True only for the caller that resolved it; false when none was active.
   * @throws "Test not found" when the test isn't this school's.
   */
  async claimActiveRedoRequest(
    testId: string,
    studentId: string,
  ): Promise<boolean> {
    await this.testService.requireTest(testId);
    const claimed = await this.redoRequests.findOneAndUpdate(
      { testId, studentId, resolvedAt: null },
      { $set: { resolvedAt: new Date() } },
      { sort: { requestedAt: -1 } },
    );
    if (!claimed) return false;
    await this.resolveRedoRequest(testId, studentId);
    return true;
  }

  /**
   * The hand-in a new redo holds: the newest open request's, or else the student's hand-in as her lists read it now, ignoring release.
   * @returns Null when she has no hand-in, or only an expired attempt not yet written.
   */
  private async handInToHold(
    testId: string,
    courseId: string,
    studentId: string,
  ): Promise<HeldHandIn | null> {
    const open = await this.redoRequests.findOne(
      { testId, studentId, resolvedAt: null },
      { sort: { requestedAt: -1, id: -1 } },
    );
    if (open) return open.held ?? null;
    const { pairs } = await this.gradingCountService.getCounts(new Date(), {
      testId,
      courseId,
      studentId,
    });
    const pair = pairs[0];
    if (!pair?.submittedAt || pair.assumedHandIn) return null;
    if (
      pair.status !== TestStatus.Submitted &&
      pair.status !== TestStatus.Graded
    )
      return null;
    const graded = pair.status === TestStatus.Graded;
    return {
      submittedAt: pair.submittedAt,
      status: pair.status,
      score: graded ? (pair.detail?.score ?? null) : null,
    };
  }

  private toRedoRequest(doc: RedoRequestDocument): RedoRequest {
    return {
      id: doc.id,
      testId: doc.testId,
      studentId: doc.studentId,
      requestedBy: doc.requestedBy,
      requestedAt: doc.requestedAt,
      resolvedAt: doc.resolvedAt,
    };
  }
}
