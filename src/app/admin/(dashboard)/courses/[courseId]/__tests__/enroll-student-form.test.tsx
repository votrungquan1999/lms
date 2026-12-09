// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addStudentsToCourseAction } from "../actions";
import { ManageEnrollmentsDialog } from "../enroll-student-form";

vi.mock("../actions", () => ({
  addStudentsToCourseAction: vi.fn(),
}));

const SCHOOL_STUDENTS = [
  { id: "s1", username: "alice", name: "Alice" },
  { id: "s2", username: "bob", name: "Bob" },
  { id: "s3", username: "cara", name: "Cara" },
];

async function openDialog(
  enrolledStudentIds: string[],
  students = SCHOOL_STUDENTS,
) {
  const user = userEvent.setup();
  render(
    <ManageEnrollmentsDialog
      courseId="course-1"
      students={students}
      enrolledStudentIds={enrolledStudentIds}
    />,
  );
  await user.click(screen.getByRole("button", { name: "Add students" }));
  return user;
}

beforeEach(() => {
  vi.mocked(addStudentsToCourseAction).mockReset();
});

describe("Feature: Add students dialog", () => {
  it("lists only school students who are not in the course yet", async () => {
    await openDialog(["s1"]);

    expect(
      screen.getByRole("heading", { name: "Add students" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/Alice/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Bob/)).not.toBeChecked();
    expect(screen.getByLabelText(/Cara/)).not.toBeChecked();
  });

  it("keeps the button off until a student is ticked, then names how many it adds", async () => {
    const user = await openDialog([]);

    expect(screen.getByRole("button", { name: "Add students" })).toBeDisabled();

    await user.click(screen.getByLabelText(/Alice/));
    expect(screen.getByRole("button", { name: "Add 1 student" })).toBeEnabled();

    await user.click(screen.getByLabelText(/Bob/));
    expect(
      screen.getByRole("button", { name: "Add 2 students" }),
    ).toBeEnabled();
  });

  it("sends only the ticked students in one action call", async () => {
    vi.mocked(addStudentsToCourseAction).mockResolvedValue({
      success: true,
      message: "Added 2 students.",
    });
    const user = await openDialog(["s1"]);

    await user.click(screen.getByLabelText(/Bob/));
    await user.click(screen.getByLabelText(/Cara/));
    await user.click(screen.getByRole("button", { name: "Add 2 students" }));

    expect(addStudentsToCourseAction).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(addStudentsToCourseAction).mock.calls[0][1];
    expect(sent.get("courseId")).toBe("course-1");
    expect(sent.getAll("studentIds")).toEqual(["s2", "s3"]);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Added 2 students.",
    );
  });

  it("says everyone is already in when no student is left to add", async () => {
    await openDialog(["s1", "s2", "s3"]);

    expect(
      screen.getByText("Everyone in your school is already in this course."),
    ).toBeInTheDocument();
  });

  it("points to the Students page when the school has no students at all", async () => {
    await openDialog([], []);

    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" &&
          element.textContent ===
            "Your school has no students yet. Create them on the Students page first.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Everyone in your school is already in this course."),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Students page" })).toHaveAttribute(
      "href",
      "/admin/students",
    );
  });

  it("shows the shared signed-out message with a sign-in link when the login ended", async () => {
    vi.mocked(addStudentsToCourseAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message:
        "You were signed out. Sign in again to add students to this course.",
    });
    const user = await openDialog([]);

    await user.click(screen.getByLabelText(/Alice/));
    await user.click(screen.getByRole("button", { name: "Add 1 student" }));

    expect(
      await screen.findByText(
        /You were signed out\. Sign in again to add students/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });
});
