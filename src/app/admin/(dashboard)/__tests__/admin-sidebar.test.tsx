// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { SidebarProvider } from "src/components/ui/sidebar";
import { TooltipProvider } from "src/components/ui/tooltip";
import { describe, expect, it, vi } from "vitest";
import { AdminSidebar } from "../admin-sidebar";
import { LeaveGuardProvider, useLeaveGuard } from "../leave-guard.state";
import { SidebarCountsProvider } from "../sidebar-counts.state";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/grading",
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

const signOut = vi.hoisted(() => vi.fn());
vi.mock("src/lib/auth-client", () => ({
  authClient: { signOut },
}));

const activeSchool = { id: "school-1", name: "Acme School" };

function renderSidebar(props: { isOwner?: boolean } = {}) {
  return render(
    <TooltipProvider>
      <SidebarProvider>
        <AdminSidebar
          email="admin@test"
          school={activeSchool}
          schools={[activeSchool]}
          {...props}
        />
      </SidebarProvider>
    </TooltipProvider>,
  );
}

describe("Feature: AdminSidebar navigation", () => {
  it("lists To grade, Courses, Question bank, Students and Join requests in order, with no Dashboard", () => {
    const { container } = renderSidebar();

    const links = within(
      container.querySelector('[data-sidebar="content"]') as HTMLElement,
    )
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);

    expect(links).toEqual([
      ["To grade", "/admin/grading"],
      ["Courses", "/admin/courses"],
      ["Question bank", "/admin/pools"],
      ["Students", "/admin/students"],
      ["Join requests", "/admin/join-requests"],
    ]);
    expect(screen.queryByText("Need actions")).not.toBeInTheDocument();
  });

  it("shows the Owner section (User roles, then Schools) only to owners", () => {
    const { container } = renderSidebar({ isOwner: true });

    expect(screen.getByText("Owner")).toBeInTheDocument();
    const owner = within(
      container.querySelector('[data-sidebar="content"]') as HTMLElement,
    )
      .getAllByRole("link")
      .slice(-2)
      .map((link) => link.getAttribute("href"));
    expect(owner).toEqual(["/admin/user-roles", "/admin/schools"]);
  });

  it("hides the Owner section from a teacher who is not an owner", () => {
    renderSidebar();

    expect(screen.queryByText("Owner")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Schools/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /User roles/ })).toBeNull();
  });
});

/**
 * Feature: AdminSidebar renders safely with no active school
 * As the LMS system
 * I want the sidebar to hide the school name and switcher, and keep
 * everything else, when the admin has no active school
 * So that the owner console and the no-school page can render inside the
 * same layout without a school to show
 */
describe("Feature: AdminSidebar renders safely with no active school", () => {
  it("shows no school name or switcher and no school links, but keeps the owner items", () => {
    render(
      <TooltipProvider>
        <SidebarProvider>
          <AdminSidebar email="admin@test" isOwner school={null} schools={[]} />
        </SidebarProvider>
      </TooltipProvider>,
    );

    expect(
      screen.queryByTestId("school-switcher-trigger"),
    ).not.toBeInTheDocument();
    for (const name of [
      /To grade/,
      /Courses/,
      /Question bank/,
      /Students/,
      /Join requests/,
    ]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    }
    expect(
      screen.getByRole("link", { name: /User roles/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Schools/ })).toBeInTheDocument();
  });
});

/**
 * Feature: AdminSidebar shows a one-school admin's school name
 * As a school admin (teacher) who belongs to exactly one school
 * I want to see my school's name in the sidebar
 * So that I always know which school my next action lands in
 */
describe("Feature: AdminSidebar shows a one-school admin's school name", () => {
  it("shows the school's name and no switcher when the admin has one school", () => {
    const school = { id: "school-1", name: "Acme School" };
    render(
      <TooltipProvider>
        <SidebarProvider>
          <AdminSidebar email="admin@test" school={school} schools={[school]} />
        </SidebarProvider>
      </TooltipProvider>,
    );

    expect(screen.getAllByText("Acme School")).toHaveLength(1);
    expect(
      screen.queryByTestId("school-switcher-trigger"),
    ).not.toBeInTheDocument();
  });
});

function UnsavedWork() {
  const { setHasWork } = useLeaveGuard();
  useEffect(() => {
    setHasWork(true);
  }, [setHasWork]);
  return null;
}

describe("Feature: Sign out asks first when the page has unsaved work", () => {
  it("shows Leave this page? and signs out only after Leave", async () => {
    signOut.mockClear();
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <LeaveGuardProvider>
          <UnsavedWork />
          <SidebarProvider>
            <AdminSidebar
              email="admin@test"
              school={activeSchool}
              schools={[activeSchool]}
            />
          </SidebarProvider>
        </LeaveGuardProvider>
      </TooltipProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await screen.findByRole("alertdialog", { name: "Leave this page?" });
    expect(signOut).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Leave" }));

    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("lands a signed-out teacher on the teacher sign-in page", async () => {
    push.mockClear();
    const user = userEvent.setup();
    renderSidebar();

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/admin/login"));
  });
});

describe("Feature: a count over 99 shows as 99+ only on the rail badge", () => {
  it("keeps the full number in the sidebar badge, the label and the tooltip text", () => {
    render(
      <TooltipProvider>
        <SidebarCountsProvider counts={{ toGrade: 120, joinRequests: 0 }}>
          <SidebarProvider>
            <AdminSidebar
              email="admin@test"
              school={activeSchool}
              schools={[activeSchool]}
            />
          </SidebarProvider>
        </SidebarCountsProvider>
      </TooltipProvider>,
    );

    expect(screen.getByTestId("rail-badge")).toHaveTextContent("99+");
    const link = screen.getByRole("link", { name: "To grade, 120 waiting" });
    expect(link).toHaveTextContent("To grade120");
  });
});
