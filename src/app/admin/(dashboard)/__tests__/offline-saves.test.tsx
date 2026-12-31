// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CreateTestDialog } from "src/app/admin/(dashboard)/courses/[courseId]/create-test-form";
import { ManageEnrollmentsDialog } from "src/app/admin/(dashboard)/courses/[courseId]/enroll-student-form";
import { DeleteTestButton } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/delete-test-button";
import { OverallFeedbackForm } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/grading-forms";
import { RegenerateWithAiDialog } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/regenerate-with-ai-dialog";
import { TestSettingsPanel } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/test-settings-panel";
import {
  CreateCourseDialog,
  NewCourseButton,
} from "src/app/admin/(dashboard)/courses/create-course-form";
import { RequestRedoDialog } from "src/app/admin/(dashboard)/grading/page-body/request-redo-dialog";
import { AddSchoolAdminForm } from "src/app/admin/(dashboard)/schools/[schoolId]/add-school-admin-form";
import { BulkImportDialog } from "src/app/admin/(dashboard)/students/bulk-import-dialog";
import { describe, expect, it, vi } from "vitest";

// Every server action on these screens fails the way a dropped connection does.
const { offline } = vi.hoisted(() => ({
  offline: () => Promise.reject(new TypeError("Failed to fetch")),
}));
vi.mock("src/app/admin/(dashboard)/courses/actions", () => ({
  createCourseAction: offline,
}));
vi.mock("src/app/admin/(dashboard)/courses/[courseId]/actions", () => ({
  createTestAction: offline,
  addStudentsToCourseAction: offline,
}));
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/actions",
  () => ({ deleteTestAction: offline }),
);
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/settings-actions",
  () => ({ setTestSettingsAction: offline }),
);
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions",
  () => ({
    saveAndNextAction: offline,
    setTestFeedbackAction: offline,
    requestRedoAction: offline,
  }),
);
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/ai-grade-actions",
  () => ({ regenerateSubmissionAction: offline }),
);
vi.mock("src/app/admin/(dashboard)/schools/actions", () => ({
  addSchoolAdminAction: offline,
}));
vi.mock("src/app/admin/(dashboard)/students/bulk-import-actions", () => ({
  previewImportAction: offline,
  bulkImportStudentsAction: offline,
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const press = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));

describe("Feature: a teacher's form keeps its place and what was typed when the internet drops", () => {
  it("New course: keeps the title and says to look in Courses, since a repeat makes a second course", async () => {
    render(
      <CreateCourseDialog schoolId="s1">
        <NewCourseButton />
      </CreateCourseDialog>,
    );
    await press("New course");
    await userEvent.type(screen.getByLabelText("Course title"), "Toán 10A1");
    await press("Create course");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The course may not have been created. Check your internet and look in Courses before trying again.",
    );
    expect(screen.getByLabelText("Course title")).toHaveValue("Toán 10A1");
  });

  it("New test: keeps the title", async () => {
    render(<CreateTestDialog courseId="c1" />);
    await press("New test");
    await userEvent.type(screen.getByLabelText("Test title"), "Kiểm tra 15'");
    await press("Create test");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The test may not have been created. Check your internet and look at this course's tests before trying again.",
    );
    expect(screen.getByLabelText("Test title")).toHaveValue("Kiểm tra 15'");
  });

  it("Add students: keeps the ticks", async () => {
    render(
      <ManageEnrollmentsDialog
        courseId="c1"
        students={[{ id: "st1", name: "Phương Thảo", username: "thao" }]}
        enrolledStudentIds={[]}
      />,
    );
    await press("Add students");
    await userEvent.click(screen.getByRole("checkbox"));
    await press("Add 1 student");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The students may not have been added. Check your internet and try again.",
    );
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("Test settings: keeps the typed time limit", async () => {
    render(
      <TestSettingsPanel
        testId="t1"
        courseId="c1"
        showGradeAfterSubmit={false}
        showCorrectAnswerAfterSubmit={false}
        timeLimitMinutes={null}
        isPractice={false}
        answerRevealMode="diff"
      />,
    );
    await userEvent.type(screen.getByLabelText("Time limit in minutes"), "45");
    await press("Save settings");

    expect(
      await screen.findByText("Not saved. Check your internet and try again."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Time limit in minutes")).toHaveValue(45);
  });

  it("Overall feedback: keeps the comment", async () => {
    render(
      <OverallFeedbackForm
        testId="t1"
        courseId="c1"
        studentId="st1"
        studentName="Phương Thảo"
        existingFeedback={null}
      />,
    );
    const box = screen.getByLabelText("Overall Test Feedback:");
    await userEvent.type(box, "Trình bày rõ ràng");
    await press("Save Feedback");

    expect(
      await screen.findByText("Not saved. Check your internet and try again."),
    ).toBeInTheDocument();
    expect(box).toHaveValue("Trình bày rõ ràng");
  });

  it("Regenerate all with AI: keeps the reason and does not claim either way", async () => {
    render(
      <RegenerateWithAiDialog
        testId="t1"
        courseId="c1"
        studentId="st1"
        open
        onOpenChange={() => {}}
      />,
    );
    await userEvent.type(screen.getByLabelText("Reason"), "Chấm quá dễ");
    await press("Regenerate all");

    expect(
      await screen.findByText(
        "AI grading may not have started. Check your internet and try again.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Reason")).toHaveValue("Chấm quá dễ");
  });

  it("Request redo: stays open with the message", async () => {
    render(
      <RequestRedoDialog
        testId="t1"
        courseId="c1"
        testTitle="Kiểm tra"
        student={{ id: "st1", name: "Phương Thảo", username: "thao" }}
        submittedAt={null}
        open
        onOpenChange={() => {}}
      />,
    );
    await press("Request redo");

    expect(
      await screen.findByText(
        "The redo may not have been requested. Check your internet and try again.",
      ),
    ).toBeInTheDocument();
  });

  it("Delete test: does not claim either way", async () => {
    render(<DeleteTestButton courseId="c1" testId="t1" />);
    await press("Delete test…");
    await press("Delete test");

    expect(
      await screen.findByText(
        "The test may not have been deleted. Check your internet and try again.",
      ),
    ).toBeInTheDocument();
  });

  it("Add school admin: keeps the picked account", async () => {
    render(
      <AddSchoolAdminForm
        schoolId="s1"
        candidates={[{ id: "u1", email: "co.lan@example.com" }]}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText("Account"), "u1");
    await press("Add admin");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The admin may not have been added. Check your internet and try again.",
    );
    expect(screen.getByLabelText("Account")).toHaveValue("u1");
  });

  it("Import students: says so and takes the same file again", async () => {
    render(<BulkImportDialog courses={[]} schoolId="s1" />);
    await press("Import from file");
    const input = screen.getByLabelText<HTMLInputElement>(/Roster file/);
    await userEvent.upload(
      input,
      new File(["name,username,password\nAn,an,12345678"], "lop.csv", {
        type: "text/csv",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The file could not be checked. Check your internet and choose it again.",
    );
    // An emptied, enabled input is what lets the same file be chosen again.
    expect(input).toBeEnabled();
    expect(input.value).toBe("");
  });
});
