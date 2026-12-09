// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { saveDisplayNameAction } = vi.hoisted(() => ({
  saveDisplayNameAction: vi.fn(),
}));
vi.mock("../actions", () => ({ saveDisplayNameAction }));

import { ProfileForm } from "../profile-form";

afterEach(() => {
  vi.clearAllMocks();
});

function renderForm(initialName = "Olive") {
  render(
    <ProfileForm
      initialName={initialName}
      username="olive"
      signInWay={{ kind: "password", username: "olive" }}
    />,
  );
}

/** The "Your teacher sees" card. */
function teacherPreview() {
  return screen.getByText("Your teacher sees").closest("div") as HTMLElement;
}

describe("Feature: the Your name form", () => {
  it("shows the name as typed, with its initials and the username, under Your teacher sees", async () => {
    // Given the form open on the current name
    renderForm();
    const field = screen.getByLabelText("Your name (what teachers see)");

    // When the student types a new name with extra spaces
    await userEvent.clear(field);
    await userEvent.type(field, "  Mai   Anh ");

    // Then the preview follows it, collapsed, with initials and the username
    const preview = within(teacherPreview());
    expect(preview.getByText("Mai Anh")).toBeInTheDocument();
    expect(preview.getByText("MA")).toBeInTheDocument();
    expect(preview.getByText("@olive")).toBeInTheDocument();
  });

  it("shows the collapsed saved name in the field after a successful save", async () => {
    // Given the action saves "Mai Anh" for what was typed with a double space
    saveDisplayNameAction.mockResolvedValueOnce({
      success: true,
      message: "Saved",
      savedName: "Mai Anh",
    });
    renderForm();
    const field = screen.getByLabelText("Your name (what teachers see)");
    await userEvent.clear(field);
    await userEvent.type(field, "Mai   Anh");

    // When the student saves
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    // Then the field holds the saved value, not the raw typing
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(field).toHaveValue("Mai Anh");
  });
});

describe("Feature: saving a name after the login ended", () => {
  it("keeps the typed name and shows the message with a Sign in link that opens a new tab", async () => {
    // Given a save that comes back signed out
    saveDisplayNameAction.mockResolvedValueOnce({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to save your name.",
    });
    renderForm();
    const field = screen.getByLabelText("Your name (what teachers see)");
    await userEvent.clear(field);
    await userEvent.type(field, "Mai Anh");

    // When the student presses Save
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText(/You were signed out/);

    // Then the name stays typed and Sign in opens the student sign-in in a new tab
    expect(field).toHaveValue("Mai Anh");
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/student/login");
    expect(link).toHaveAttribute("target", "_blank");
  });
});
