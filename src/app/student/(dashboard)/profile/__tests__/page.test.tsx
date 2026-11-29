// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { StudentSession } from "src/lib/session";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../actions", () => ({ saveDisplayNameAction: vi.fn() }));

import StudentProfilePage from "../page";

beforeEach(async () => {
  await setupTestDb();
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/** Signs in a student created in a fresh school. */
async function signInStudent(input: {
  email: string;
  username: string;
  name: string;
  displayName?: string;
}) {
  const school = await addTestSchool("Alpha School");
  const { studentService } = getTestServices(school.id);
  const student = await studentService.createStudentDocument({
    authUserId: `auth-${input.username}`,
    username: input.username,
    name: input.name,
    createdBy: "admin-1",
  });
  if (input.displayName) {
    await studentService.setDisplayName(
      student.id,
      input.displayName,
      "student",
    );
  }
  signInAs(
    new StudentSession({
      userId: `auth-${input.username}`,
      email: input.email,
      username: input.username,
      studentId: student.id,
      schoolId: school.id,
    }),
  );
}

/**
 * Feature: the "Your name" page
 * As a student
 * I want to see the name teachers see, my username and how I sign in
 * So that I can change my name without confusion about my account
 */
describe("Feature: the Your name page", () => {
  it("tells a username account it signs in with its username and password, never showing the internal email", async () => {
    await signInStudent({
      email: "olive@lms.internal",
      username: "olive",
      name: "Nguyen Thi Olive",
    });

    const { container } = render(await StudentProfilePage());

    expect(
      screen.getByRole("group", { name: "How you sign in" }),
    ).toHaveTextContent("With your username olive and password");
    expect(container.textContent).not.toContain("lms.internal");
  });

  it("tells a Google account it signs in with Google and shows its email", async () => {
    await signInStudent({
      email: "olive.tran@gmail.com",
      username: "olive",
      name: "Nguyen Thi Olive",
    });

    render(await StudentProfilePage());

    expect(
      screen.getByRole("group", { name: "How you sign in" }),
    ).toHaveTextContent("With Google · olive.tran@gmail.com");
  });

  it("opens the field with the nickname when one is set", async () => {
    await signInStudent({
      email: "olive@lms.internal",
      username: "olive",
      name: "Nguyen Thi Olive",
      displayName: "Olive",
    });

    render(await StudentProfilePage());

    expect(screen.getByLabelText("Your name (what teachers see)")).toHaveValue(
      "Olive",
    );
  });

  it("opens the field with the teacher-typed name when no nickname is set", async () => {
    await signInStudent({
      email: "olive@lms.internal",
      username: "olive",
      name: "Nguyen Thi Olive",
    });

    render(await StudentProfilePage());

    expect(screen.getByLabelText("Your name (what teachers see)")).toHaveValue(
      "Nguyen Thi Olive",
    );
  });

  it("opens the field empty when the student has neither a nickname nor a typed name", async () => {
    await signInStudent({
      email: "olive@lms.internal",
      username: "olive",
      name: "  ",
    });

    render(await StudentProfilePage());

    expect(screen.getByLabelText("Your name (what teachers see)")).toHaveValue(
      "",
    );
  });
});
