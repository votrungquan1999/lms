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

  it("orders names by the Vietnamese alphabet, ignoring case, with Đ after D", async () => {
    for (const [index, name] of [
      "Đức",
      "Dung",
      "Cường",
      "bảo",
      "Ánh",
    ].entries()) {
      await createStudent(`student-${index}`, name);
    }

    render(await StudentsPage({ searchParams: Promise.resolve({}) }));

    const names = screen
      .getAllByTestId("student-name")
      .map((name) => name.textContent);
    expect(names).toEqual(["Ánh", "bảo", "Cường", "Dung", "Đức"]);
  });

  it("shows each student's nickname, sorts by it, and still finds a student by the name the teacher typed", async () => {
    const olive = await createStudent("olive", "Nguyen Thi Olive");
    const ben = await createStudent("ben", "Anh Tran");
    const services = getTestServices();
    await services.studentService.setDisplayName(olive.id, "Olive", olive.id);
    await services.studentService.setDisplayName(ben.id, "Zed", ben.id);

    // Nickname order is Olive, Zed (typed-name order would be Anh, Nguyen)
    render(await StudentsPage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getAllByTestId("student-name").map((name) => name.textContent),
    ).toEqual(["Olive", "Zed"]);
    cleanup();

    // The typed name finds the student, without accents or case
    render(
      await StudentsPage({ searchParams: Promise.resolve({ q: "NGUYEN" }) }),
    );
    expect(
      screen.getAllByTestId("student-name").map((name) => name.textContent),
    ).toEqual(["Olive"]);
    cleanup();

    // The nickname finds her too
    render(await StudentsPage({ searchParams: Promise.resolve({ q: "zed" }) }));
    expect(
      screen.getAllByTestId("student-name").map((name) => name.textContent),
    ).toEqual(["Zed"]);
  });

  it("shows 'Set by you' only beside a nickname that differs from the name this school's teacher typed, and explains it in a footnote", async () => {
    const services = getTestServices();
    const olive = await createStudent("olive", "Nguyen Thi Olive");
    await services.studentService.setDisplayName(olive.id, "Olive", olive.id);
    const sameName = await createStudent("same", "Same Name");
    await services.studentService.setDisplayName(
      sameName.id,
      " Same Name ",
      sameName.id,
    );
    await createStudent("plain", "Plain Student");
    const joiner = await services.studentService.createStudentDocument({
      authUserId: "auth-joiner",
      username: "joiner",
      name: "Joiner Typed",
      createdBy: "self-signup",
    });
    await services.studentService.setDisplayName(joiner.id, "Jo", joiner.id);

    render(await StudentsPage({ searchParams: Promise.resolve({}) }));

    const setByYou = (id: string) =>
      screen
        .getByTestId(`student-row-${id}`)
        .querySelector("[data-testid='student-set-by']")?.textContent ?? null;
    expect(setByYou(olive.id)).toBe("Set by you: Nguyen Thi Olive");
    expect(setByYou(sameName.id)).toBeNull();
    expect(setByYou(joiner.id)).toBeNull();
    expect(screen.getAllByTestId("student-set-by")).toHaveLength(1);
    expect(
      screen.getByText(
        "Each student's name is the one they set under 'Your name', or the one you typed if they haven't set one. Where they differ, the name you typed shows as 'Set by you'. Students sign in with their @username or Google.",
      ),
    ).toBeInTheDocument();
  });

  it("says '1 student' for one student and '0 students' for none in the subtitle", async () => {
    const empty = render(
      await StudentsPage({ searchParams: Promise.resolve({}) }),
    );
    expect(
      screen.getByText("0 students registered in Test School"),
    ).toBeInTheDocument();
    empty.unmount();

    await createStudent("amy", "Amy Lee");
    render(await StudentsPage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByText("1 student registered in Test School"),
    ).toBeInTheDocument();
  });

  it("orders students with the same name by id, so their order never changes between visits", async () => {
    // Fixed ids in the reverse of the list's newest-first order, so only the
    // id tie-break can produce id order.
    const fixedIds = ["student-1", "student-2", "student-3", "student-4"];
    const students = [];
    for (const [index, username] of [
      "twin-a",
      "twin-b",
      "twin-c",
      "twin-d",
    ].entries()) {
      const created = await createStudent(username, "Twin Student");
      await db
        .collection("student")
        .updateOne({ id: created.id }, { $set: { id: fixedIds[index] } });
      students.push({ ...created, id: fixedIds[index] });
    }

    render(await StudentsPage({ searchParams: Promise.resolve({}) }));

    const shownIds = screen
      .getAllByTestId(/^student-row-/)
      .map((row) =>
        row.getAttribute("data-testid")?.replace("student-row-", ""),
      );
    expect(shownIds).toEqual(students.map((student) => student.id).sort());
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

  describe("paging", () => {
    async function seedStudents(count: number, prefix = "Pupil") {
      for (let i = 0; i < count; i++) {
        const n = String(i).padStart(3, "0");
        await createStudent(`pupil${n}`, `${prefix} ${n}`);
      }
    }

    async function renderPage(
      params: Record<string, string | string[] | undefined>,
    ) {
      render(await StudentsPage({ searchParams: Promise.resolve(params) }));
      return screen
        .queryAllByTestId("student-name")
        .map((el) => el.textContent);
    }

    it("shows 50 students a page with the range, numbered page links and Previous/Next that are plain text at the ends", async () => {
      await seedStudents(51);

      const first = await renderPage({});
      expect(first).toHaveLength(50);
      expect(first[0]).toBe("Pupil 000");
      expect(first[49]).toBe("Pupil 049");
      expect(screen.getByText("1–50 of 51")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Page 2" })).toHaveAttribute(
        "href",
        "/admin/students?page=2",
      );
      expect(screen.getByRole("link", { name: "Page 1" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
        "href",
        "/admin/students?page=2",
      );
      expect(screen.queryByRole("link", { name: "Previous" })).toBeNull();
      expect(screen.getByText("Previous")).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      cleanup();

      const second = await renderPage({ page: "2" });
      expect(second).toEqual(["Pupil 050"]);
      expect(screen.getByText("51–51 of 51")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Page 2" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
        "href",
        "/admin/students",
      );
      expect(screen.queryByRole("link", { name: "Next" })).toBeNull();
      expect(screen.getByText("Next")).toHaveAttribute("aria-disabled", "true");
    });

    it("clamps or ignores a bad page, keeps the search in every link and counts the matches, and hides the pager when one page is enough", async () => {
      await seedStudents(51);

      expect(await renderPage({ page: "999" })).toEqual(["Pupil 050"]);
      cleanup();
      expect(await renderPage({ page: "99999999999999999999" })).toEqual([
        "Pupil 050",
      ]);
      cleanup();
      for (const bad of ["0", "-1", "abc"]) {
        expect(await renderPage({ page: bad })).toHaveLength(50);
        cleanup();
      }

      expect(await renderPage({ q: "pupil", page: "2" })).toEqual([
        "Pupil 050",
      ]);
      expect(screen.getByText("51–51 of 51")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
        "href",
        "/admin/students?q=pupil",
      );
      expect(screen.getByRole("link", { name: "Page 2" })).toHaveAttribute(
        "href",
        "/admin/students?q=pupil&page=2",
      );
      cleanup();

      // 10 matches fit on one page: the whole pager row, range line included, is gone.
      expect(await renderPage({ q: "pupil04" })).toHaveLength(10);
      expect(screen.getByText("All students (10)")).toBeInTheDocument();
      expect(
        screen.queryByRole("navigation", { name: "Pagination" }),
      ).toBeNull();
      cleanup();

      expect(await renderPage({ q: "zzz" })).toEqual([]);
      expect(
        screen.queryByRole("navigation", { name: "Pagination" }),
      ).toBeNull();
    });
  });
});
