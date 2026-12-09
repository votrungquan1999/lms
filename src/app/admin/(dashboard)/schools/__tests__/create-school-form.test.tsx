// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSchoolAction } from "../actions";
import { CreateSchoolForm } from "../create-school-form";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("../actions", () => ({ createSchoolAction: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Feature: creating a school opens it", () => {
  it("opens the new school's page after it is created", async () => {
    // Given the owner filled in a name and a slug, and the school is created
    vi.mocked(createSchoolAction).mockResolvedValue({
      success: true,
      message: "School created.",
      schoolId: "school-42",
    });
    render(<CreateSchoolForm />);
    await userEvent.type(screen.getByLabelText("Name"), "Acme");
    await userEvent.type(screen.getByLabelText("Slug"), "acme");

    // When they press Create school
    await userEvent.click(
      screen.getByRole("button", { name: "Create school" }),
    );

    // Then that school's page opens
    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith("/admin/schools/school-42"),
    );
  });

  it("stays on the form and shows the reason when the school is not created", async () => {
    // Given the slug is already taken
    vi.mocked(createSchoolAction).mockResolvedValue({
      success: false,
      message: "A school with that slug already exists",
    });
    render(<CreateSchoolForm />);
    await userEvent.type(screen.getByLabelText("Name"), "Acme");
    await userEvent.type(screen.getByLabelText("Slug"), "acme");

    // When they press Create school
    await userEvent.click(
      screen.getByRole("button", { name: "Create school" }),
    );

    // Then the reason shows and no page opens
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A school with that slug already exists",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("keeps the typed name and slug when the school is not created", async () => {
    // Given the slug is already taken
    vi.mocked(createSchoolAction).mockResolvedValue({
      success: false,
      message: "A school with that slug already exists",
    });
    render(<CreateSchoolForm />);
    await userEvent.type(screen.getByLabelText("Name"), "Acme");
    await userEvent.type(screen.getByLabelText("Slug"), "acme");

    // When they press Create school and the refusal shows
    await userEvent.click(
      screen.getByRole("button", { name: "Create school" }),
    );
    await screen.findByRole("alert");

    // Then what they typed is still in the boxes
    expect(screen.getByLabelText("Name")).toHaveValue("Acme");
    expect(screen.getByLabelText("Slug")).toHaveValue("acme");
  });

  it("offers a Sign in link in a new tab when the login ended", async () => {
    vi.mocked(createSchoolAction).mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to create the school.",
    });
    render(<CreateSchoolForm />);
    await userEvent.type(screen.getByLabelText("Name"), "Acme");
    await userEvent.type(screen.getByLabelText("Slug"), "acme");

    await userEvent.click(
      screen.getByRole("button", { name: "Create school" }),
    );

    const link = await screen.findByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/admin/login");
    expect(link).toHaveAttribute("target", "_blank");
  });
});
