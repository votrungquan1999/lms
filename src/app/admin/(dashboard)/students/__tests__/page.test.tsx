// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Db } from "mongodb";
import { insertRawEnrollment } from "src/tests/raw-enrollment-seeds";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentsPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());

async function createStudent(username: string, name: string) {
  return getTestServices().studentService.createStudentDocument({
    authUserId: `auth-${username}`,
    username,
    name,
    createdBy: "admin",
  });
}

/**
 * Feature: Admin Students page
 * As a teacher
 * I want my school's students listed A to Z with how many courses each is in
 * So that I can find a student and see their workload at a glance
 */
describe("Feature: Admin Students page", () => {
  let db: Db;

  beforeEach(async () => {
    ({ db } = await setupTestDb());
  });

  afterEach(async () => {
    await teardownTestDb();
  });

  it("lists students A to Z as rows with initials, name, @username and the courses enrolled in this school", async () => {
    const services = getTestServices();
    const zed = await createStudent("zed", "Zed Zimmer");
    const amy = await createStudent("amy.lee", "Amy Lee");
    const mia = await createStudent("mia", "Mia Mora");
    const algebra = await services.courseService.createCourse({
      title: "Algebra",
      description: "",
      createdBy: "admin",
    });
    const biology = await services.courseService.createCourse({
      title: "Biology",
      description: "",
      createdBy: "admin",
    });
    await services.enrollmentService.enrollStudent(algebra.id, amy.id, "admin");
    await services.enrollmentService.enrollStudent(biology.id, amy.id, "admin");
    await services.enrollmentService.enrollStudent(algebra.id, mia.id, "admin");

    // A course of another school never counts toward this school's number.
    const other = await addTestSchool("Other School");
    const foreignCourse = await getTestServices(
      other.id,
    ).courseService.createCourse({
      title: "Foreign",
      description: "",
      createdBy: "admin",
    });
    await insertRawEnrollment(db, foreignCourse.id, zed.id);

    const ui = await StudentsPage({ searchParams: Promise.resolve({}) });
    render(ui);

    expect(
      screen.getByText("3 students registered in Test School"),
    ).toBeInTheDocument();
    expect(screen.getByText("All students (3)")).toBeInTheDocument();

    const rows = screen.getAllByTestId(/^student-row-/);
    expect(
      rows.map((row) => within(row).getByTestId("student-name").textContent),
    ).toEqual(["Amy Lee", "Mia Mora", "Zed Zimmer"]);
    expect(within(rows[0]).getByText("@amy.lee")).toBeInTheDocument();
    expect(within(rows[0]).getByText("AL")).toBeInTheDocument();
    expect(within(rows[0]).getByText("2 courses enrolled")).toBeInTheDocument();
    expect(within(rows[1]).getByText("1 course enrolled")).toBeInTheDocument();
    expect(within(rows[2]).getByText("0 courses enrolled")).toBeInTheDocument();
  });

  it("always shows the Ways to add students card, in an empty school and in one with students", async () => {
    const waysText = [
      "New account: full name, username and a password (8+ characters).",
      "Someone who already has an account, here or at another school, by username.",
      "A .csv or .xlsx roster: check the preview, optionally enroll into courses.",
    ];

    const emptyUi = await StudentsPage({ searchParams: Promise.resolve({}) });
    const empty = render(emptyUi);
    expect(screen.getByText("Ways to add students")).toBeInTheDocument();
    for (const text of waysText) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(screen.getByText("No students yet")).toBeInTheDocument();
    empty.unmount();

    await createStudent("amy", "Amy Lee");
    const filledUi = await StudentsPage({ searchParams: Promise.resolve({}) });
    render(filledUi);
    expect(screen.getByText("Ways to add students")).toBeInTheDocument();
    for (const text of waysText) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
  });

  describe("search", () => {
    async function seedSearchable() {
      await createStudent("vana", "Nguyễn Văn An");
      await createStudent("an.binh", "Bình Trần");
      await createStudent("cuong", "Cường Võ");
      await createStudent("dle", "Dũng Lê");
    }

    async function renderSearch(q: string | string[]) {
      render(await StudentsPage({ searchParams: Promise.resolve({ q }) }));
      return screen
        .queryAllByTestId("student-name")
        .map((el) => el.textContent);
    }

    it("matches the typed text against the name or the @username, ignoring accents", async () => {
      await seedSearchable();

      expect(await renderSearch("an")).toEqual(["Bình Trần", "Nguyễn Văn An"]);
      cleanup();
      expect(await renderSearch("dung")).toEqual(["Dũng Lê"]);
      cleanup();
      expect(await renderSearch("@an")).toEqual(["Bình Trần"]);
      cleanup();
      expect(await renderSearch("van an")).toEqual(["Nguyễn Văn An"]);
      cleanup();
      expect(await renderSearch("an nguyen")).toEqual([]);
      cleanup();
      expect(await renderSearch(["dung", "an"])).toEqual(["Dũng Lê"]);
      cleanup();
      expect(await renderSearch("   ")).toHaveLength(4);
    });

    it("keeps the typed text in a labelled search box, counts the matches in the list title and the school in the subtitle, and says No students match when nothing does", async () => {
      await seedSearchable();

      expect(await renderSearch("an")).toHaveLength(2);
      expect(screen.getByText("All students (2)")).toBeInTheDocument();
      expect(
        screen.getByText("4 students registered in Test School"),
      ).toBeInTheDocument();
      const box = screen.getByRole("searchbox", { name: "Search students" });
      expect(box).toHaveValue("an");
      expect(box).toHaveAttribute("placeholder", "Search by name or @username");
      expect(screen.getByText("A to Z by name")).toBeInTheDocument();
      cleanup();

      expect(await renderSearch("zzz")).toEqual([]);
      expect(screen.getByText("No students match")).toBeInTheDocument();
      expect(screen.queryByText("No students yet")).not.toBeInTheDocument();
      expect(screen.getByText("Ways to add students")).toBeInTheDocument();
    });

    it("shows the search box in an empty school too, above the No students yet state", async () => {
      render(await StudentsPage({ searchParams: Promise.resolve({}) }));

      expect(
        screen.getByRole("searchbox", { name: "Search students" }),
      ).toBeInTheDocument();
      expect(screen.getByText("No students yet")).toBeInTheDocument();
    });
  });
});
