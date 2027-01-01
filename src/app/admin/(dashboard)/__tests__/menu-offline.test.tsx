// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SidebarProvider } from "src/components/ui/sidebar";
import { TooltipProvider } from "src/components/ui/tooltip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminSidebar } from "../admin-sidebar";

const { push, signOut, switchSchoolAction } = vi.hoisted(() => ({
  push: vi.fn(),
  signOut: vi.fn(),
  switchSchoolAction: vi.fn(),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/admin/grading",
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("src/lib/auth-client", () => ({ authClient: { signOut } }));
vi.mock("../switch-school-actions", () => ({ switchSchoolAction }));

const alpha = { id: "alpha", name: "Trường THPT Nguyễn Trãi" };
const beta = { id: "beta", name: "Lớp học thầy Tuấn" };
const offline = new TypeError("Failed to fetch");

beforeEach(() => {
  vi.clearAllMocks();
  render(
    <TooltipProvider>
      <SidebarProvider>
        <AdminSidebar email="co@test" school={alpha} schools={[alpha, beta]} />
      </SidebarProvider>
    </TooltipProvider>,
  );
});

describe("Feature: the teacher's menu while the internet is down", () => {
  it("keeps the page and says the school may not have been switched", async () => {
    switchSchoolAction.mockRejectedValue(offline);

    await userEvent.click(screen.getByTestId("school-switcher-trigger"));
    await userEvent.click(
      await screen.findByRole("menuitemradio", { name: beta.name }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The school may not have been switched. Check your internet and try again.",
    );
    expect(screen.getByTestId("school-switcher-trigger")).toHaveTextContent(
      alpha.name,
    );

    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says the teacher may still be signed in when Sign out fails", async () => {
    signOut.mockRejectedValue(offline);

    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You may still be signed in. Check your internet and try again.",
    );
    expect(push).not.toHaveBeenCalled();
  });
});
