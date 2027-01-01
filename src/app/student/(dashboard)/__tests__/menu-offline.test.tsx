// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setScreenWidth } from "src/tests/screen-width";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudentTopBar } from "../student-top-bar";

const { push, signOut, switchSchoolAction } = vi.hoisted(() => ({
  push: vi.fn(),
  signOut: vi.fn(),
  switchSchoolAction: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/student/dashboard",
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("src/lib/auth-client", () => ({ authClient: { signOut } }));
vi.mock("../switch-school-actions", () => ({ switchSchoolAction }));

const alpha = { id: "alpha", name: "Trường THPT Nguyễn Trãi" };
const beta = { id: "beta", name: "Lớp học thầy Tuấn" };
const offline = new TypeError("Failed to fetch");
let restoreScreen: () => void;

beforeEach(() => {
  vi.clearAllMocks();
  restoreScreen = setScreenWidth(1280);
  render(
    <StudentTopBar
      name="Phương Thảo"
      username="thao"
      school={alpha}
      schools={[alpha, beta]}
    />,
  );
});

afterEach(() => restoreScreen());

const openMenu = () =>
  userEvent.click(screen.getByRole("button", { name: /^Phương Thảo/ }));

describe("Feature: the student's menu while the internet is down", () => {
  it("keeps the page and says the school may not have been switched", async () => {
    switchSchoolAction.mockRejectedValue(offline);

    await openMenu();
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: beta.name }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The school may not have been switched. Check your internet and try again.",
    );
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });

  it("says the student may still be signed in when Sign out fails", async () => {
    signOut.mockRejectedValue(offline);

    await openMenu();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Sign out" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You may still be signed in. Check your internet and try again.",
    );
    expect(push).not.toHaveBeenCalled();
  });
});
