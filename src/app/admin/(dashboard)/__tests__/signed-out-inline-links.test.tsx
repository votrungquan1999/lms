// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReleaseGradeButton } from "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/(tabs)/submissions/release-grade-button";
import { ApproveRejectButtons } from "src/app/admin/(dashboard)/join-requests/approve-reject-buttons";
import { RoleRow } from "src/app/admin/(dashboard)/user-roles/role-row";
import { Role } from "src/lib/session";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  grantAdminAction,
  revokeAdminAction,
  approveAction,
  rejectAction,
  releaseTestAction,
} = vi.hoisted(() => ({
  grantAdminAction: vi.fn(),
  revokeAdminAction: vi.fn(),
  approveAction: vi.fn(),
  rejectAction: vi.fn(),
  releaseTestAction: vi.fn(),
}));

vi.mock("src/app/admin/(dashboard)/user-roles/actions", () => ({
  grantAdminAction,
  revokeAdminAction,
}));
vi.mock("src/app/admin/(dashboard)/join-requests/actions", () => ({
  approveJoinRequestAction: approveAction,
  rejectJoinRequestAction: rejectAction,
}));
vi.mock(
  "src/app/admin/(dashboard)/courses/[courseId]/tests/[testId]/grading/actions",
  () => ({ releaseTestAction }),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

function expectSignInLink() {
  const link = screen.getByRole("link", { name: "Sign in" });
  expect(link).toHaveAttribute("href", "/admin/login");
  expect(link).toHaveAttribute("target", "_blank");
}

describe("Feature: one-line errors offer a Sign in link when the login ended", () => {
  it("user roles: a refused grant says so and links to Sign in", async () => {
    grantAdminAction.mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to make them a teacher.",
    });
    render(
      <RoleRow
        userId="u1"
        email="t@example.com"
        role={Role.Student}
        hasStudentProfile={false}
        isSelf={false}
        schoolNames={[]}
      >
        <span>Teacher</span>
      </RoleRow>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Make admin" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to make them a teacher.",
    );
    expectSignInLink();
  });

  it("join requests: a refused approval says so and links to Sign in", async () => {
    approveAction.mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to approve the request.",
    });
    render(
      <ApproveRejectButtons
        requestId="r1"
        studentName="Sample Student"
        studentUsername="sample"
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /Approve/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to approve the request.",
    );
    expectSignInLink();
  });

  it("join requests: an ordinary refusal stays plain text", async () => {
    rejectAction.mockResolvedValue({
      success: false,
      message: "That request was already handled.",
    });
    render(
      <ApproveRejectButtons
        requestId="r1"
        studentName="Sample Student"
        studentUsername="sample"
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /Reject/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That request was already handled.",
    );
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it("submissions: a refused release says so and links to Sign in", async () => {
    releaseTestAction.mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to release the grades.",
    });
    render(
      <ReleaseGradeButton
        row={{ studentId: "s1", name: "Sample Student" } as never}
        courseId="c1"
        testId="t1"
        onReleased={vi.fn()}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Release grade to Sample Student" }),
    );

    expect(
      await screen.findByText(/You were signed out\. Sign in again/),
    ).toBeInTheDocument();
    expectSignInLink();
  });
});
