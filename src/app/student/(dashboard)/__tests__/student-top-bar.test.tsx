// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push, refresh, signOut, switchSchoolAction } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
  switchSchoolAction: vi.fn(),
}));
let pathname = "/student/dashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push, refresh }),
}));
vi.mock("src/lib/auth-client", () => ({ authClient: { signOut } }));
vi.mock("../switch-school-actions", () => ({ switchSchoolAction }));

import { StudentTopBar } from "../student-top-bar";

const alpha = { id: "school-a", name: "Alpha School" };
const beta = { id: "school-b", name: "Beta School" };

function renderBar(schools = [alpha]) {
  render(
    <StudentTopBar
      name="Kid Nguyen"
      username="kid"
      school={alpha}
      schools={schools}
    />,
  );
}

beforeEach(() => {
  pathname = "/student/dashboard";
  vi.clearAllMocks();
});

/**
 * Feature: the student top bar
 * As a student on any student page
 * I want the logo, My courses and my name menu always in reach
 * So that I can get home, switch school, rename myself or leave
 */
describe("Feature: the student top bar", () => {
  it("links the logo and My courses to the student home", () => {
    renderBar();

    const bar = screen.getByRole("banner");
    expect(
      within(bar).getByRole("link", { name: "STEM Venture" }),
    ).toHaveAttribute("href", "/student/dashboard");
    expect(
      within(bar).getByRole("link", { name: "My courses" }),
    ).toHaveAttribute("href", "/student/dashboard");
  });

  it.each([
    ["/student/dashboard", true],
    ["/student/results", true],
    ["/student/courses/c1", true],
    ["/student/profile", false],
    ["/student/courses/c1/tests/t1", false],
  ])("marks My courses current on %s: %s", (path, current) => {
    pathname = path;
    renderBar();

    const link = screen.getByRole("link", { name: "My courses" });
    if (current) expect(link).toHaveAttribute("aria-current", "page");
    else expect(link).not.toHaveAttribute("aria-current");
  });

  it("offers no school list to a one-school student", async () => {
    renderBar([alpha]);

    await userEvent.click(screen.getByRole("button", { name: /Kid Nguyen/ }));

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("@kid")).toBeInTheDocument();
    expect(within(menu).queryByText("Switch school")).not.toBeInTheDocument();
    expect(within(menu).queryByRole("menuitemradio")).not.toBeInTheDocument();
  });

  it("posts the picked school when a two-school student switches", async () => {
    renderBar([alpha, beta]);

    await userEvent.click(screen.getByRole("button", { name: /Kid Nguyen/ }));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Beta School" }),
    );

    expect(switchSchoolAction).toHaveBeenCalledTimes(1);
    const posted = switchSchoolAction.mock.calls[0][0] as FormData;
    expect(posted.get("schoolId")).toBe("school-b");
  });

  it("signs out and lands on the student sign-in page", async () => {
    renderBar();

    await userEvent.click(screen.getByRole("button", { name: /Kid Nguyen/ }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Sign out" }),
    );

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/student/login");
  });
});
