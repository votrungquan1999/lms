// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StudentSession } from "src/lib/session";
import {
  addTestSchool,
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  usePathname: () => "/student/dashboard",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("src/lib/auth-client", () => ({
  authClient: { signOut: vi.fn() },
}));

import StudentDashboardLayout from "../layout";

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

beforeEach(async () => {
  await setupTestDb();
});

afterEach(async () => {
  await teardownTestDb();
  vi.clearAllMocks();
});

/**
 * Feature: the student top bar and name menu
 * As a student who belongs to more than one school
 * I want my name and school in the top bar and the account actions in one menu
 * So that I always know where I'm working and can switch school, rename myself or sign out
 */
describe("Feature: the student top bar holds the name menu", () => {
  it("opens a name menu with the username, the school list, Your name and Sign out for a two-school student", async () => {
    // Given a student in two schools, active in Beta
    const alpha = await addTestSchool("Alpha School");
    const beta = await addTestSchool("Beta School");
    const student = await getTestServices(
      alpha.id,
    ).studentService.createStudentDocument({
      authUserId: "auth-kid",
      username: "kid",
      name: "Kid Nguyen",
      createdBy: "admin-1",
    });
    await getTestServices(beta.id).studentService.addToSchool(student.id);
    signInAs(
      new StudentSession({
        email: "student@example.com",
        userId: "auth-kid",
        username: "kid",
        studentId: student.id,
        schoolId: beta.id,
      }),
    );

    // When the layout renders and the student opens the name menu
    render(await StudentDashboardLayout({ children: <div>Content</div> }));
    const bar = screen.getByRole("banner");
    const nameButton = within(bar).getByRole("button", { name: /^Kid Nguyen/ });
    expect(nameButton).toHaveTextContent("Beta School");
    await userEvent.click(nameButton);

    // Then the menu shows the username, both schools with the active one checked, Your name and Sign out
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("@kid")).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitemradio", { name: "Beta School" }),
    ).toBeChecked();
    expect(
      within(menu).getByRole("menuitemradio", { name: "Alpha School" }),
    ).not.toBeChecked();
    expect(
      within(menu).getByRole("menuitem", { name: "Your name" }),
    ).toHaveAttribute("href", "/student/profile");
    expect(
      within(menu).getByRole("menuitem", { name: "Sign out" }),
    ).toBeInTheDocument();
  });

  it("shows the nickname in the top bar when the student has set one", async () => {
    const school = await addTestSchool("Alpha School");
    const { studentService } = getTestServices(school.id);
    const student = await studentService.createStudentDocument({
      authUserId: "auth-kid",
      username: "kid",
      name: "Kid Nguyen",
      createdBy: "admin-1",
    });
    await studentService.setDisplayName(student.id, "Kiddo", "auth-kid");
    signInAs(
      new StudentSession({
        userId: "auth-kid",
        email: "kid@lms.internal",
        username: "kid",
        studentId: student.id,
        schoolId: school.id,
      }),
    );

    render(await StudentDashboardLayout({ children: <div>Content</div> }));

    const bar = screen.getByRole("banner");
    expect(within(bar).getByRole("button", { name: /^Kiddo/ })).toBeVisible();
    expect(within(bar).queryByText("Kid Nguyen")).not.toBeInTheDocument();
  });
});
