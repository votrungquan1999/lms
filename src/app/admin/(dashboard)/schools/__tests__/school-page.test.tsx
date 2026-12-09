// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Db } from "mongodb";
import { AdminSession } from "src/lib/session";
import { StudentService } from "src/lib/student-service";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SchoolDetailBreadcrumb from "../../@breadcrumb/schools/[schoolId]/page";
import SchoolDetailPage from "../[schoolId]/page";
import { addSchoolAdminAction, removeSchoolAdminAction } from "../actions";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
  notFound: vi.fn(() => {
    throw new Error("not found called");
  }),
}));
vi.mock("../actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../actions")>()),
  removeSchoolAdminAction: vi.fn(),
  addSchoolAdminAction: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

function signInAsOwner(isAdminEmail: boolean) {
  signInAs(
    new AdminSession({
      userId: "owner-1",
      email: "owner@example.com",
      school: null,
    }),
    { isAdminEmail },
  );
}

/**
 * Feature: the owner sees one school's admins
 * As the platform owner
 * I want to open a school and see who already administers it
 * So that I know who to add to or remove from it
 */
describe("Feature: the owner sees one school's admins", () => {
  let db: Db;

  beforeEach(async () => {
    const setup = await setupTestDb();
    db = setup.db;
    signInAsOwner(true);
  });

  afterEach(async () => {
    await teardownTestDb();
    vi.clearAllMocks();
  });

  it("forbids a recorded admin who is not the owner", async () => {
    signInAsOwner(false);
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });

    await expect(
      SchoolDetailPage({ params: Promise.resolve({ schoolId: school.id }) }),
    ).rejects.toThrow("forbidden called");
  });

  it("calls notFound() for a school id that doesn't exist", async () => {
    await expect(
      SchoolDetailPage({ params: Promise.resolve({ schoolId: "missing" }) }),
    ).rejects.toThrow("not found called");
  });

  it("lists only accounts with a membership as this school's admins", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    const memberInsert = await db.collection("user").insertOne({
      email: "member@example.com",
      name: "Member",
      role: "admin",
    });
    await db
      .collection("user")
      .insertOne({ email: "non-member@example.com", name: "Non Member" });
    await schoolService.addMembership(
      school.id,
      memberInsert.insertedId.toString(),
      "owner-1",
    );

    const ui = await SchoolDetailPage({
      params: Promise.resolve({ schoolId: school.id }),
    });
    render(ui);

    const rows = screen.getAllByTestId(/^school-admin-row-/);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText("member@example.com")).toBeInTheDocument();
    // The non-member is offered as a candidate to add, never rendered as
    // an existing admin row.
    expect(
      screen.getByRole("option", { name: "non-member@example.com" }),
    ).toBeInTheDocument();
  });

  it("does not offer a student's account as a candidate for admin", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    const student = await db.collection("user").insertOne({
      email: "pupil@lms.internal",
      name: "Pupil",
    });
    await db
      .collection("user")
      .insertOne({ email: "teacher@example.com", name: "Teacher" });
    await new StudentService(db, school.id).createStudentDocument({
      authUserId: student.insertedId.toString(),
      username: "pupil",
      name: "Pupil",
      createdBy: "owner-1",
    });

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );

    expect(
      screen.getByRole("option", { name: "teacher@example.com" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "pupil@lms.internal" }),
    ).not.toBeInTheDocument();
  });

  it("starts the Account picker on a disabled Pick an account option and sends nothing until an account is chosen", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    const teacher = await db
      .collection("user")
      .insertOne({ email: "teacher@example.com", name: "Teacher" });

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );

    const picker = screen.getByLabelText("Account");
    expect(picker).toHaveValue("");
    expect(
      screen.getByRole("option", { name: "Pick an account" }),
    ).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Add admin" }));
    expect(addSchoolAdminAction).not.toHaveBeenCalled();

    await userEvent.selectOptions(picker, "teacher@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Add admin" }));

    await waitFor(() => expect(addSchoolAdminAction).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(addSchoolAdminAction).mock.calls[0][1];
    expect(sent.get("userId")).toBe(teacher.insertedId.toString());
  });

  it("offers only the first 100 accounts to pick from, and says how many exist", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    await db.collection("user").insertMany(
      Array.from({ length: 101 }, (_, index) => ({
        email: `teacher-${String(index).padStart(3, "0")}@example.com`,
        name: `Teacher ${index}`,
      })),
    );

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );

    // The placeholder plus the first 100 accounts.
    expect(screen.getAllByRole("option")).toHaveLength(101);
    expect(
      screen.queryByRole("option", { name: "teacher-100@example.com" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Showing first 100 of 101 accounts."),
    ).toBeInTheDocument();
  });

  it("still lists an admin whose account isn't among the first 100", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    // Fills the picker's 100-account cap with names that sort before the
    // admin below, so the admin's own account falls outside it.
    await db.collection("user").insertMany(
      Array.from({ length: 100 }, (_, index) => ({
        email: `teacher-${String(index).padStart(3, "0")}@example.com`,
        name: `Teacher ${index}`,
      })),
    );
    const memberInsert = await db.collection("user").insertOne({
      email: "zzz-outside-the-cap@example.com",
      name: "Outside The Cap",
      role: "admin",
    });
    const userId = memberInsert.insertedId.toString();
    await schoolService.addMembership(school.id, userId, "owner-1");

    const ui = await SchoolDetailPage({
      params: Promise.resolve({ schoolId: school.id }),
    });
    render(ui);

    const row = screen.getByTestId(`school-admin-row-${userId}`);
    expect(
      within(row).getByText("zzz-outside-the-cap@example.com"),
    ).toBeInTheDocument();
  });

  it("keeps the school list on the left with only this school marked as open", async () => {
    const { schoolService } = getTestServices();
    const acme = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    await schoolService.createSchool({
      name: "Zeta",
      slug: "zeta",
      createdBy: "owner-1",
    });

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: acme.id }),
      }),
    );

    // The harness's default "Test School" is listed too.
    expect(
      screen.getByRole("heading", { name: "All schools (3)" }),
    ).toBeInTheDocument();
    const current = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.getAttribute("href"))).toEqual([
      `/admin/schools/${acme.id}`,
    ]);
  });

  it("leaves the Create school form off a school's page", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );

    expect(
      screen.queryByRole("button", { name: "Create school" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("School name"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add admin" }),
    ).toBeInTheDocument();
  });

  it("counts the admins and shows each with initials, plus a note on who the picker lists", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    const member = await db.collection("user").insertOne({
      email: "ada@example.com",
      name: "Ada Lovelace",
      role: "admin",
    });
    await schoolService.addMembership(
      school.id,
      member.insertedId.toString(),
      "owner-1",
    );

    await db
      .collection("user")
      .insertOne({ email: "grace@example.com", name: "Grace Hopper" });

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Admins (1)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Lists accounts by email that are not admins of this school yet.",
      ),
    ).toBeInTheDocument();
    const row = screen.getByTestId(`school-admin-row-${member.insertedId}`);
    expect(within(row).getByText("AL")).toBeInTheDocument();
  });

  it("asks before removing an admin from the school, says it reaches this school only, and sends one removal on confirm", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    const member = await db.collection("user").insertOne({
      email: "ada@example.com",
      name: "Ada Lovelace",
      role: "admin",
    });
    await schoolService.addMembership(
      school.id,
      member.insertedId.toString(),
      "owner-1",
    );
    vi.mocked(removeSchoolAdminAction).mockResolvedValue({
      success: true,
      message: "",
    });
    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );
    const row = screen.getByTestId(`school-admin-row-${member.insertedId}`);

    await userEvent.click(
      within(row).getByRole("button", { name: "Remove from this school" }),
    );

    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByText("Remove ada@example.com from Acme?"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("They lose access to Acme only."),
    ).toBeInTheDocument();
    expect(removeSchoolAdminAction).not.toHaveBeenCalled();

    const confirm = within(dialog).getByRole("button", { name: "Remove" });
    expect(confirm).toHaveClass("text-destructive");
    expect(confirm).not.toHaveClass("bg-primary");

    await userEvent.click(confirm);

    await waitFor(() =>
      expect(removeSchoolAdminAction).toHaveBeenCalledTimes(1),
    );
    const sent = vi.mocked(removeSchoolAdminAction).mock.calls[0][1];
    expect(sent.get("schoolId")).toBe(school.id);
    expect(sent.get("userId")).toBe(member.insertedId.toString());
  });

  it("sends no removal when the owner cancels the confirm", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    const member = await db.collection("user").insertOne({
      email: "ada@example.com",
      name: "Ada Lovelace",
      role: "admin",
    });
    await schoolService.addMembership(
      school.id,
      member.insertedId.toString(),
      "owner-1",
    );
    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );
    const row = screen.getByTestId(`school-admin-row-${member.insertedId}`);

    await userEvent.click(
      within(row).getByRole("button", { name: "Remove from this school" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(removeSchoolAdminAction).not.toHaveBeenCalled();
  });

  it("says No admins yet under an Admins (0) heading and keeps the Add admin form above it", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );

    const heading = screen.getByRole("heading", { name: "Admins (0)" });
    const addButton = screen.getByRole("button", { name: "Add admin" });
    expect(screen.getByText("No admins yet.")).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^school-admin-row-/)).toHaveLength(0);
    expect(
      addButton.compareDocumentPosition(heading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("says No accounts left to add and disables Add admin when every account is already an admin", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });
    const users = await db.collection("user").find({}).toArray();
    for (const user of users) {
      await schoolService.addMembership(
        school.id,
        user._id.toString(),
        "owner-1",
      );
    }

    render(
      await SchoolDetailPage({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    );

    expect(screen.getByText("No accounts left to add.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add admin" })).toBeDisabled();
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(
      screen.getByRole("option", { name: "Pick an account" }),
    ).toBeDisabled();
  });

  it("forbids a non-owner admin the breadcrumb too, so the school's name never shows", async () => {
    signInAsOwner(false);
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });

    await expect(
      SchoolDetailBreadcrumb({
        params: Promise.resolve({ schoolId: school.id }),
      }),
    ).rejects.toThrow("forbidden called");
  });

  it("shows the owner the school's name in the breadcrumb", async () => {
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });

    const ui = await SchoolDetailBreadcrumb({
      params: Promise.resolve({ schoolId: school.id }),
    });
    render(ui);

    expect(screen.getByText("Acme")).toBeInTheDocument();
  });
});
