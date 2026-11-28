// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import type { Db } from "mongodb";
import { AdminSession } from "src/lib/session";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UserRolesPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

/**
 * Feature: an owner sees everyone who can sign in and their current access
 * As an owner (Tier 2)
 * I want to see every account that can sign in, with its current role
 * So that I know who already has administrator access before granting more
 */
describe("Feature: an owner sees everyone who can sign in and their current access", () => {
  let db: Db;

  beforeEach(async () => {
    const setup = await setupTestDb();
    db = setup.db;

    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );
  });

  afterEach(async () => {
    await teardownTestDb();
    vi.clearAllMocks();
  });

  it("lists every account by email with its current role, defaulting a roleless account to student", async () => {
    // Given: one recorded admin and one pre-role-model account with no
    // `role` key at all (must read as student, not crash or admin).
    // Inserted student-then-admin (reverse of alphabetical) so the sort
    // assertion below can't pass by coincidence of insertion order.
    await db.collection("user").insertOne({
      email: "student1@lms.internal",
      name: "Student One",
    });
    await db.collection("user").insertOne({
      email: "admin1@example.com",
      name: "Admin One",
      role: "admin",
    });

    const ui = await UserRolesPage();
    render(ui);

    const rows = screen.getAllByTestId(/^user-role-row-/);
    expect(rows).toHaveLength(2);
    // Alphabetical by email, not insertion order — covers both the sort
    // and that every account (student included) gets a row.
    expect(rows.map((row) => within(row).getByText(/@/).textContent)).toEqual([
      "admin1@example.com",
      "student1@lms.internal",
    ]);

    const adminRow = rows.find((row) =>
      within(row).queryByText("admin1@example.com"),
    );
    expect(adminRow).toBeDefined();
    expect(
      within(adminRow as HTMLElement).getByText("Admin"),
    ).toBeInTheDocument();

    const studentRow = rows.find((row) =>
      within(row).queryByText("student1@lms.internal"),
    );
    expect(studentRow).toBeDefined();
    expect(
      within(studentRow as HTMLElement).getByText("Student"),
    ).toBeInTheDocument();
  });
  it('titles the list "Accounts (n)" with the sorted-by-email subtitle and shows each account\'s initials', async () => {
    // Given: three accounts
    await db.collection("user").insertMany([
      { email: "c@example.com", name: "Cara Nguyen", role: "admin" },
      { email: "a@example.com", name: "Ann Lee" },
      { email: "b@example.com", name: "Bo" },
    ]);

    // When: the owner opens the page
    render(await UserRolesPage());

    // Then: the list says how many accounts it shows, and how they are ordered
    expect(
      screen.getByRole("heading", { name: "Accounts (3)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Everyone who can sign in, and their current access. Sorted by email.",
      ),
    ).toBeInTheDocument();

    // And: each row starts with the person's initials
    const rows = screen.getAllByTestId(/^user-role-row-/);
    expect(
      rows.map((row) => within(row).getByText(/^[A-Z]{1,2}$/).textContent),
    ).toEqual(["AL", "B", "CN"]);
  });

  it("says how many accounts exist when more than 100 are listed, and counts only the rows shown", async () => {
    // Given: 101 accounts
    const pad = (n: number) => String(n).padStart(3, "0");
    await db.collection("user").insertMany(
      Array.from({ length: 101 }, (_, n) => ({
        email: `person${pad(n)}@example.com`,
        name: `Person ${pad(n)}`,
      })),
    );

    // When: the owner opens the page
    render(await UserRolesPage());

    // Then: the list stops at 100 and the sentence gives the total
    expect(
      screen.getByRole("heading", { name: "Accounts (100)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Showing first 100 of 101 accounts."),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId(/^user-role-row-/)).toHaveLength(100);
  });

  it("refuses an administrator who is not an owner", async () => {
    // Given: a signed-in admin whose email is not an owner email
    signInAs(
      new AdminSession({
        userId: "admin-1",
        email: "admin@example.com",
        school: null,
      }),
      { isAdminEmail: false },
    );

    // When / Then: the page forbids instead of listing accounts
    await expect(UserRolesPage()).rejects.toThrow("forbidden called");
  });

  it("shows a student's account the 'can't be an admin' sentence instead of a Make admin button", async () => {
    // Given: a Google-joined student (a real-looking email) with a profile
    const inserted = await db.collection("user").insertOne({
      email: "kim.tran@gmail.com",
      name: "Kim Tran",
    });
    await getTestServices().studentService.createStudentDocument({
      authUserId: inserted.insertedId.toHexString(),
      username: "kimtran",
      name: "Kim Tran",
      createdBy: "self-signup",
    });

    // When: the owner opens the page
    render(await UserRolesPage());

    // Then: the row explains instead of offering the action
    const row = screen.getByTestId(`user-role-row-${inserted.insertedId}`);
    expect(
      within(row).getByText("Student account · can't be an admin"),
    ).toBeInTheDocument();
    expect(
      within(row).queryByRole("button", { name: "Make admin" }),
    ).not.toBeInTheDocument();
  });

  it("treats a student of another school as a student account too", async () => {
    // Given: a student whose profile belongs to a school other than the owner's
    const otherSchool = await addTestSchool();
    const inserted = await db.collection("user").insertOne({
      email: "lan@gmail.com",
      name: "Lan Pham",
    });
    await getTestServices(otherSchool.id).studentService.createStudentDocument({
      authUserId: inserted.insertedId.toHexString(),
      username: "lanpham",
      name: "Lan Pham",
      createdBy: "self-signup",
    });

    // When: the owner opens the page
    render(await UserRolesPage());

    // Then: the row still cannot be made admin
    const row = screen.getByTestId(`user-role-row-${inserted.insertedId}`);
    expect(
      within(row).getByText("Student account · can't be an admin"),
    ).toBeInTheDocument();
    expect(
      within(row).queryByRole("button", { name: "Make admin" }),
    ).not.toBeInTheDocument();
  });

  it("keeps Make admin for a Google account with no student profile", async () => {
    // Given: an account with a real-looking email and no student profile
    const inserted = await db.collection("user").insertOne({
      email: "teacher@gmail.com",
      name: "Teacher Hoa",
    });

    // When: the owner opens the page
    render(await UserRolesPage());

    // Then: the row offers Make admin and no sentence
    const row = screen.getByTestId(`user-role-row-${inserted.insertedId}`);
    expect(
      within(row).getByRole("button", { name: "Make admin" }),
    ).toBeEnabled();
    expect(
      within(row).queryByText("Student account · can't be an admin"),
    ).not.toBeInTheDocument();
  });

  it("still offers Revoke admin to an admin who also has a student profile", async () => {
    // Given: an admin account that also has a student profile
    const inserted = await db.collection("user").insertOne({
      email: "both@example.com",
      name: "Both Roles",
      role: "admin",
    });
    await getTestServices().studentService.createStudentDocument({
      authUserId: inserted.insertedId.toHexString(),
      username: "bothroles",
      name: "Both Roles",
      createdBy: "self-signup",
    });

    // When: the owner opens the page
    render(await UserRolesPage());

    // Then: the role decides first, so the admin can still be revoked
    const row = screen.getByTestId(`user-role-row-${inserted.insertedId}`);
    expect(
      within(row).getByRole("button", { name: "Revoke admin" }),
    ).toBeEnabled();
    expect(
      within(row).queryByText("Student account · can't be an admin"),
    ).not.toBeInTheDocument();
  });
});
