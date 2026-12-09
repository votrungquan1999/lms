// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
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
import {
  UnsavedAnswersGuardProvider,
  useUnsavedAnswersGuard,
} from "../unsaved-answers-guard.state";

const alpha = { id: "school-a", name: "Alpha School" };
const beta = { id: "school-b", name: "Beta School" };

/** Stands in for a test page that holds an answer that is not saved. */
function UnsavedAnswer() {
  const { setHasUnsaved } = useUnsavedAnswersGuard();
  useEffect(() => {
    setHasUnsaved(true);
  }, [setHasUnsaved]);
  return null;
}

function renderBar(schools = [alpha], { unsaved = false } = {}) {
  render(
    <UnsavedAnswersGuardProvider>
      {unsaved ? <UnsavedAnswer /> : null}
      <StudentTopBar
        name="Kid Nguyen"
        username="kid"
        school={alpha}
        schools={schools}
      />
    </UnsavedAnswersGuardProvider>,
  );
}

beforeEach(() => {
  pathname = "/student/dashboard";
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

  it("draws a book glyph inside the logo tile", () => {
    renderBar();

    const logo = within(screen.getByRole("banner")).getByRole("link", {
      name: "STEM Venture",
    });
    const glyph = logo.querySelector("svg.lucide-book-open");
    expect(glyph).toBeInTheDocument();
    expect(glyph).toHaveAttribute("aria-hidden", "true");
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

  it("draws initials without the @ for a student shown by username", () => {
    render(
      <StudentTopBar
        name="@olive"
        username="olive"
        school={alpha}
        schools={[alpha]}
      />,
    );

    expect(screen.getAllByText("O").length).toBeGreaterThan(0);
    expect(screen.queryByText("@", { exact: true })).toBeNull();
  });

  it("offers no school list to a one-school student", async () => {
    renderBar([alpha]);

    await userEvent.click(screen.getByRole("button", { name: /^Kid Nguyen/ }));

    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("@kid")).toBeInTheDocument();
    expect(within(menu).queryByText("Switch school")).not.toBeInTheDocument();
    expect(within(menu).queryByRole("menuitemradio")).not.toBeInTheDocument();
  });

  it("posts the picked school when a two-school student switches", async () => {
    renderBar([alpha, beta]);

    await userEvent.click(screen.getByRole("button", { name: /^Kid Nguyen/ }));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: "Beta School" }),
    );

    expect(switchSchoolAction).toHaveBeenCalledTimes(1);
    const posted = switchSchoolAction.mock.calls[0][0] as FormData;
    expect(posted.get("schoolId")).toBe("school-b");
  });

  it("signs out and lands on the student sign-in page", async () => {
    renderBar();

    await userEvent.click(screen.getByRole("button", { name: /^Kid Nguyen/ }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Sign out" }),
    );

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/student/login");
  });

  describe("with an answer that is not saved", () => {
    async function clickSignOut() {
      await userEvent.click(
        screen.getByRole("button", { name: /^Kid Nguyen/ }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: "Sign out" }),
      );
    }

    it("asks first and stays signed in on Keep working", async () => {
      renderBar([alpha], { unsaved: true });

      await clickSignOut();

      const dialog = await screen.findByRole("alertdialog", {
        name: "Sign out?",
      });
      expect(dialog).toHaveTextContent(
        "You have answers you haven't saved. Signing out loses them.",
      );
      expect(signOut).not.toHaveBeenCalled();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Keep working" }),
      );
      expect(signOut).not.toHaveBeenCalled();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("signs out and lands on the student sign-in page on Sign out in the dialog", async () => {
      renderBar([alpha], { unsaved: true });

      await clickSignOut();
      const dialog = await screen.findByRole("alertdialog");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Sign out" }),
      );

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(push).toHaveBeenCalledWith("/student/login");
    });

    it("asks from the phone sheet too", async () => {
      renderBar([alpha], { unsaved: true });

      await userEvent.click(
        screen.getByRole("button", { name: "Menu, signed in as Kid Nguyen" }),
      );
      const sheet = await screen.findByRole("dialog");
      await userEvent.click(
        within(sheet).getByRole("button", { name: "Sign out" }),
      );

      expect(
        await screen.findByRole("alertdialog", { name: "Sign out?" }),
      ).toBeInTheDocument();
      expect(signOut).not.toHaveBeenCalled();
    });
  });

  describe("on a phone", () => {
    async function openSheet() {
      await userEvent.click(
        screen.getByRole("button", { name: "Menu, signed in as Kid Nguyen" }),
      );
      return screen.findByRole("dialog");
    }

    it("opens a sheet naming the student with My courses, Your name and Sign out, and no school list for one school", async () => {
      renderBar([alpha]);

      const sheet = await openSheet();

      expect(sheet).toHaveTextContent("Kid Nguyen");
      expect(sheet).toHaveTextContent("@kid · Alpha School");
      expect(
        within(sheet).getByRole("link", { name: "My courses" }),
      ).toHaveAttribute("aria-current", "page");
      expect(
        within(sheet).getByRole("link", { name: "Your name" }),
      ).toHaveAttribute("href", "/student/profile");
      expect(
        within(sheet).getByRole("button", { name: "Sign out" }),
      ).toBeInTheDocument();
      expect(
        within(sheet).queryByText("Switch school"),
      ).not.toBeInTheDocument();
    });

    it("lists both schools with the active one marked and posts the picked school, closing the sheet", async () => {
      renderBar([alpha, beta]);

      const sheet = await openSheet();
      expect(
        within(sheet).getByRole("button", { name: "Alpha School" }),
      ).toHaveAttribute("aria-current", "true");
      await userEvent.click(
        within(sheet).getByRole("button", { name: "Beta School" }),
      );

      expect(switchSchoolAction).toHaveBeenCalledTimes(1);
      const posted = switchSchoolAction.mock.calls[0][0] as FormData;
      expect(posted.get("schoolId")).toBe("school-b");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("signs out from the sheet and lands on the student sign-in page", async () => {
      renderBar();

      const sheet = await openSheet();
      await userEvent.click(
        within(sheet).getByRole("button", { name: "Sign out" }),
      );

      expect(signOut).toHaveBeenCalledTimes(1);
      expect(push).toHaveBeenCalledWith("/student/login");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("closes the sheet when the window widens to 768px", async () => {
      let width = 390;
      const listeners = new Set<() => void>();
      window.matchMedia = vi.fn((query: string) => ({
        matches: width >= Number(/min-width: (\d+)px/.exec(query)?.[1]),
        media: query,
        addEventListener: (_: string, listener: () => void) =>
          listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) =>
          listeners.delete(listener),
      })) as unknown as typeof window.matchMedia;
      renderBar();
      await openSheet();

      width = 768;
      act(() => {
        for (const listener of listeners) listener();
      });

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
