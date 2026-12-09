// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReleaseMode } from "../grading-page-body.type";
import { ReleaseDialog } from "../release-dialog";
import { type ReleaseStudent, ReleaseStudentStatus } from "../release-students";

const { releaseTestAction } = vi.hoisted(() => ({
  releaseTestAction: vi.fn(),
}));
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions",
  () => ({ releaseTestAction }),
);

const students: ReleaseStudent[] = [
  {
    id: "a",
    name: "Alice",
    storedName: "Alice",
    username: "alice",
    status: ReleaseStudentStatus.Graded,
  },
  {
    id: "b",
    name: "Bob",
    storedName: "Bob",
    username: "bob",
    status: ReleaseStudentStatus.Graded,
  },
  {
    id: "c",
    name: "Cara",
    storedName: "Cara",
    username: "cara",
    status: ReleaseStudentStatus.Waiting,
  },
];

function renderDialog(
  props: Partial<Parameters<typeof ReleaseDialog>[0]> = {},
) {
  return render(
    <ReleaseDialog
      testId="t1"
      courseId="c1"
      testTitle="Midterm"
      counts={{
        graded: 2,
        waiting: 1,
        stillWriting: 0,
        redoRequested: 0,
        notStarted: 0,
      }}
      students={students}
      offerCorrectAnswers={false}
      choiceQuestionCount={0}
      open
      onOpenChange={() => {}}
      {...props}
    />,
  );
}

describe("Feature: the release dialog opens pre-set", () => {
  afterEach(() => vi.clearAllMocks());

  it("hints that the whole test includes students graded later", () => {
    renderDialog();

    expect(
      screen.getByText("Includes students graded later"),
    ).toBeInTheDocument();
  });

  it("opens in chosen mode with the given students ticked", () => {
    // Given the dialog is told to start with Alice chosen
    renderDialog({
      initialMode: ReleaseMode.Chosen,
      initialChosenIds: new Set(["a"]),
    });

    // Then it shows the chosen-students mode with Alice ticked and a button for one student
    expect(
      screen.getByRole("radio", { name: /Only chosen students/ }),
    ).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Alice/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Bob/ })).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: "Release to 1 student" }),
    ).toBeEnabled();
  });

  it("drops a pre-ticked student who is not Graded and keeps her listed under her status", () => {
    // Given Alice and Cara (who is still waiting for grading) are pre-ticked
    renderDialog({
      initialMode: ReleaseMode.Chosen,
      initialChosenIds: new Set(["a", "c"]),
    });

    // Then only Alice counts, and Cara is listed under Not graded yet without a message
    expect(
      screen.getByRole("button", { name: "Release to 1 student" }),
    ).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: /Cara/ })).not.toBeChecked();
    expect(screen.getByText("Not graded yet")).toBeInTheDocument();
    expect(screen.getByText("Waiting for grading")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows only the graded count in the subtitle", () => {
    // Given two graded students and one waiting
    renderDialog();

    // Then the subtitle names the graded count and nothing else
    expect(screen.getByText("2 graded students")).toBeInTheDocument();
    expect(screen.queryByText(/waiting/)).not.toBeInTheDocument();
  });

  it("says 1 graded student in the singular", () => {
    renderDialog({
      counts: {
        graded: 1,
        waiting: 0,
        stillWriting: 0,
        redoRequested: 0,
        notStarted: 0,
      },
    });
    expect(screen.getByText("1 graded student")).toBeInTheDocument();
  });

  it("counts the students not yet released on the select-all button and draws released ones unticked", () => {
    // Given Alice is released, Bob is graded, and the dialog is in chosen mode
    renderDialog({
      initialMode: ReleaseMode.Chosen,
      students: [
        { ...students[0], status: ReleaseStudentStatus.Released },
        students[1],
        students[2],
      ] as ReleaseStudent[],
    });

    // Then the button counts only Bob, and Alice is disabled, unticked and noted Released
    expect(
      screen.getByRole("button", { name: "Select all not yet released (1)" }),
    ).toBeEnabled();
    const alice = screen.getByRole("checkbox", { name: /Alice/ });
    expect(alice).toBeDisabled();
    expect(alice).not.toBeChecked();
    expect(screen.getByText("Released")).toBeInTheDocument();
    expect(screen.getByText("0 selected")).toBeInTheDocument();
  });

  it("goes back to the initial mode and ticks after it is closed", async () => {
    // Given the dialog opened with Alice ticked in chosen mode, and the teacher switched to the whole test
    const onOpenChange = vi.fn();
    renderDialog({
      initialMode: ReleaseMode.Chosen,
      initialChosenIds: new Set(["a"]),
      onOpenChange,
    });
    await userEvent.click(screen.getByRole("radio", { name: /Whole test/ }));
    expect(screen.getByRole("button", { name: "Release" })).toBeEnabled();

    // When the dialog closes
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    // Then the mode and ticks are back to the initial values
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(
      screen.getByRole("radio", { name: /Only chosen students/ }),
    ).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Alice/ })).toBeChecked();
  });

  it("reports the mode and the number of students once a release went through", async () => {
    // Given a successful release action
    releaseTestAction.mockResolvedValue({ success: true, message: "Released" });
    const onReleased = vi.fn();
    renderDialog({
      initialMode: ReleaseMode.Chosen,
      initialChosenIds: new Set(["a", "b"]),
      onReleased,
    });

    // When the teacher releases
    await userEvent.click(
      screen.getByRole("button", { name: "Release to 2 students" }),
    );

    // Then one chosen-mode release carries exactly the ticked students, and the caller hears the mode and the count
    await vi.waitFor(() =>
      expect(onReleased).toHaveBeenCalledWith({
        mode: ReleaseMode.Chosen,
        count: 2,
      }),
    );
    expect(releaseTestAction).toHaveBeenCalledTimes(1);
    const form = releaseTestAction.mock.calls[0]?.[1] as FormData;
    expect(form.get("mode")).toBe(ReleaseMode.Chosen);
    expect(form.getAll("studentId").sort()).toEqual(["a", "b"]);
    expect(form.get("alsoCorrectAnswers")).toBeNull();
  });

  it("releases only the students still ticked when one is unticked before Release", async () => {
    // Given Alice and Bob arrive ticked and the teacher unticks Bob
    releaseTestAction.mockResolvedValue({ success: true, message: "Released" });
    const onReleased = vi.fn();
    renderDialog({
      initialMode: ReleaseMode.Chosen,
      initialChosenIds: new Set(["a", "b"]),
      onReleased,
    });
    await userEvent.click(screen.getByRole("checkbox", { name: /Bob/ }));

    // When the teacher releases
    await userEvent.click(
      screen.getByRole("button", { name: "Release to 1 student" }),
    );

    // Then only Alice is sent and counted
    await vi.waitFor(() =>
      expect(onReleased).toHaveBeenCalledWith({
        mode: ReleaseMode.Chosen,
        count: 1,
      }),
    );
    const form = releaseTestAction.mock.calls[0]?.[1] as FormData;
    expect(form.getAll("studentId")).toEqual(["a"]);
  });

  it("keeps the dialog open with the refusal and tells the caller nothing when the server refuses", async () => {
    // Given the server refuses the release
    releaseTestAction.mockResolvedValue({
      success: false,
      message: "Nothing was released. Open redo: Bob",
    });
    const onReleased = vi.fn();
    const onOpenChange = vi.fn();
    renderDialog({
      initialMode: ReleaseMode.Chosen,
      initialChosenIds: new Set(["a", "b"]),
      onReleased,
      onOpenChange,
    });

    // When the teacher releases
    await userEvent.click(
      screen.getByRole("button", { name: "Release to 2 students" }),
    );

    // Then the refusal shows, the ticks stay and nothing closes or reports
    expect(await screen.findByText(/Open redo: Bob/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Bob/ })).toBeChecked();
    expect(onReleased).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
