// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { setEnrollmentsAction } from "../../actions";
import { StudentsListProvider } from "../students-list.state";
import { StudentsList } from "../students-list.ui";

vi.mock("../../actions", () => ({ setEnrollmentsAction: vi.fn() }));

describe("Feature: removing a student from the course", () => {
  it("shows a Sign in link when the login ended before the remove", async () => {
    vi.mocked(setEnrollmentsAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message:
        "You were signed out. Sign in again to change who is in this course.",
    });
    const user = userEvent.setup();
    render(
      <StudentsListProvider
        rows={[
          {
            id: "s1",
            name: "Olive",
            storedName: "Olive",
            setByYou: null,
            username: "olive",
            joined: "1 Jan 2026",
          },
        ]}
      >
        <StudentsList courseId="c1" />
      </StudentsListProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: "Remove Olive from this course" }),
    );
    const confirm = within(await screen.findByRole("alertdialog")).getByRole(
      "button",
      { name: "Remove" },
    );
    expect(confirm).toHaveClass("text-destructive");
    expect(confirm).not.toHaveClass("bg-primary");
    await user.click(confirm);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to change who is in this course.",
    );
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });
});
