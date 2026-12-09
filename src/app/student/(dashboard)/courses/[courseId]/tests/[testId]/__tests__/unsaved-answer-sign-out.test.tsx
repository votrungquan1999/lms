// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push, refresh, signOut } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/student/dashboard",
  useRouter: () => ({ push, refresh }),
}));
vi.mock("src/lib/auth-client", () => ({ authClient: { signOut } }));
vi.mock("src/app/student/(dashboard)/switch-school-actions", () => ({
  switchSchoolAction: vi.fn(),
}));
vi.mock("../actions", () => ({ submitAnswerAction: vi.fn() }));
vi.mock("../answer-image-actions", () => ({
  requestAnswerImageUploadSlotsAction: vi.fn(),
}));

import { StudentTopBar } from "src/app/student/(dashboard)/student-top-bar";
import { UnsavedAnswersGuardProvider } from "src/app/student/(dashboard)/unsaved-answers-guard.state";
import { AnswerForm } from "../answer-form";
import { TestTakingProvider } from "../test-taking.state";

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
});

function renderTestPage() {
  render(
    <UnsavedAnswersGuardProvider>
      <TestTakingProvider
        studentId="student-1"
        testId="test-1"
        questionIds={["q-1"]}
      >
        <StudentTopBar
          name="Kid Nguyen"
          username="kid"
          school={{ id: "school-a", name: "Alpha School" }}
          schools={[{ id: "school-a", name: "Alpha School" }]}
        />
        <AnswerForm
          testId="test-1"
          courseId="course-1"
          schoolId="school-a"
          questionId="q-1"
          questionType="free_text"
          existingAnswer=""
        />
      </TestTakingProvider>
    </UnsavedAnswersGuardProvider>,
  );
}

async function clickSignOut() {
  await userEvent.click(screen.getByRole("button", { name: /^Kid Nguyen/ }));
  await userEvent.click(
    await screen.findByRole("menuitem", { name: "Sign out" }),
  );
}

describe("Feature: signing out from a test page with an answer not saved", () => {
  it("asks first once the student has typed an answer on the page", async () => {
    renderTestPage();
    await userEvent.type(
      screen.getByPlaceholderText("Type your answer here..."),
      "Paris",
    );

    await clickSignOut();

    expect(
      await screen.findByRole("alertdialog", { name: "Sign out?" }),
    ).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out at once when nothing is typed", async () => {
    renderTestPage();

    await clickSignOut();

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(signOut).toHaveBeenCalled();
  });
});
