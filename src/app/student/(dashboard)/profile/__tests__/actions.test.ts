import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const requireStudentSession = vi.fn();
vi.mock("src/lib/auth-singleton", () => ({
  getAuthService: vi.fn(async () => ({ requireStudentSession })),
}));

import { SignedOutError } from "src/lib/signed-out";
import { saveDisplayNameAction } from "../actions";

beforeEach(async () => {
  await setupTestDb();
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

function form(fields: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) formData.set(key, value);
  return formData;
}

/** Two students in one school; the first is signed in. */
async function seedTwoStudents() {
  const school = await addTestSchool("Alpha School");
  const { studentService } = getTestServices(school.id);
  const olive = await studentService.createStudentDocument({
    authUserId: "auth-olive",
    username: "olive",
    name: "Nguyen Thi Olive",
    createdBy: "admin-1",
  });
  const ben = await studentService.createStudentDocument({
    authUserId: "auth-ben",
    username: "ben",
    name: "Tran Van Ben",
    createdBy: "admin-1",
  });
  requireStudentSession.mockResolvedValue({
    userId: "auth-olive",
    studentId: olive.id,
    schoolId: school.id,
  });
  return { studentService, olive, ben };
}

/**
 * Feature: a student sets the name teachers see
 * As a student
 * I want to save my own display name
 * So that teachers see it, and nobody else's name can be changed through my form
 */
describe("Feature: a student saves their display name", () => {
  it("changes only the signed-in student's record even when the form names another student", async () => {
    const { studentService, olive, ben } = await seedTwoStudents();

    const result = await saveDisplayNameAction(
      null,
      form({ displayName: "Olive", studentId: ben.id }),
    );

    expect(result.success).toBe(true);
    const [savedOlive, savedBen] = await studentService.findByIds([
      olive.id,
      ben.id,
    ]);
    const byId = new Map([savedOlive, savedBen].map((s) => [s.id, s]));
    expect(byId.get(olive.id)?.displayName).toBe("Olive");
    expect(byId.get(ben.id)?.displayName).toBeNull();
  });

  it("refuses a name of only spaces with 'Enter your name' and keeps the old name", async () => {
    const { studentService, olive } = await seedTwoStudents();
    await saveDisplayNameAction(null, form({ displayName: "Olive" }));

    const result = await saveDisplayNameAction(
      null,
      form({ displayName: " \t " }),
    );

    expect(result).toEqual({ success: false, message: "Enter your name" });
    const [saved] = await studentService.findByIds([olive.id]);
    expect(saved.displayName).toBe("Olive");
  });

  it("refuses a name of only zero-width characters with 'Enter your name' and keeps the old name", async () => {
    const { studentService, olive } = await seedTwoStudents();
    await saveDisplayNameAction(null, form({ displayName: "Olive" }));

    const result = await saveDisplayNameAction(
      null,
      form({ displayName: "\u200B\u200D\u2060" }),
    );

    expect(result).toEqual({ success: false, message: "Enter your name" });
    const [saved] = await studentService.findByIds([olive.id]);
    expect(saved.displayName).toBe("Olive");
  });

  it("drops a trailing right-to-left override so the name cannot reverse the text after it", async () => {
    const { studentService, olive } = await seedTwoStudents();

    const result = await saveDisplayNameAction(
      null,
      form({ displayName: "Olive\u202E" }),
    );

    expect(result).toEqual({
      success: true,
      message: "Saved",
      savedName: "Olive",
    });
    const [saved] = await studentService.findByIds([olive.id]);
    expect(saved.displayName).toBe("Olive");
  });

  it("keeps a Vietnamese name with accents as typed", async () => {
    const { studentService, olive } = await seedTwoStudents();

    await saveDisplayNameAction(
      null,
      form({ displayName: "Nguyễn Thị Ánh Tuyết" }),
    );

    const [saved] = await studentService.findByIds([olive.id]);
    expect(saved.displayName).toBe("Nguyễn Thị Ánh Tuyết");
  });

  it("collapses spaces, tabs and line breaks inside the name into one space", async () => {
    const { studentService, olive } = await seedTwoStudents();

    await saveDisplayNameAction(
      null,
      form({ displayName: "  Olive  \t Grace\nNguyen " }),
    );

    const [saved] = await studentService.findByIds([olive.id]);
    expect(saved.displayName).toBe("Olive Grace Nguyen");
  });

  it("accepts 60 characters and refuses 61 with 'Use at most 60 characters'", async () => {
    const { studentService, olive } = await seedTwoStudents();

    const accepted = await saveDisplayNameAction(
      null,
      form({ displayName: "a".repeat(60) }),
    );
    const refused = await saveDisplayNameAction(
      null,
      form({ displayName: "b".repeat(61) }),
    );

    expect(accepted.success).toBe(true);
    expect(refused).toEqual({
      success: false,
      message: "Use at most 60 characters",
    });
    const [saved] = await studentService.findByIds([olive.id]);
    expect(saved.displayName).toBe("a".repeat(60));
  });

  it("counts an emoji as one character toward the 60", async () => {
    const { studentService, olive } = await seedTwoStudents();
    const sixtyEmoji = `Olive${"😀".repeat(55)}`;

    const result = await saveDisplayNameAction(
      null,
      form({ displayName: sixtyEmoji }),
    );

    expect(result).toEqual({
      success: true,
      message: "Saved",
      savedName: sixtyEmoji,
    });
    const [saved] = await studentService.findByIds([olive.id]);
    expect(saved.displayName).toBe(sixtyEmoji);
  });
});

describe("Feature: saving a name after the login ended", () => {
  it("answers with the signed-out reply when no one is signed in", async () => {
    requireStudentSession.mockRejectedValueOnce(new SignedOutError("student"));

    const result = await saveDisplayNameAction(
      null,
      form({ displayName: "Olive" }),
    );

    expect(result).toEqual({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to save your name.",
    });
  });
});
