// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { Db } from "mongodb";
import { AdminSession } from "src/lib/session";
import {
  getTestServices,
  servicesSingletonMockFactory,
  setupTestDb,
  signInAs,
  teardownTestDb,
} from "src/tests/render-server-page";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SchoolsPage from "../page";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn(() => {
    throw new Error("redirect called");
  }),
  forbidden: vi.fn(() => {
    throw new Error("forbidden called");
  }),
}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

/**
 * Feature: the schools console is owner-only
 * As the LMS system
 * I want the schools console to demand the same Tier-2 owner check as
 * user-roles
 * So that a recorded admin who isn't the owner can never reach it, even
 * before any school exists to grant them into
 */
describe("Feature: the schools console is owner-only", () => {
  let db: Db;

  beforeEach(async () => {
    ({ db } = await setupTestDb());
  });

  afterEach(async () => {
    await teardownTestDb();
    vi.clearAllMocks();
  });

  it("forbids a recorded admin who is not the owner", async () => {
    signInAs(
      new AdminSession({
        userId: "admin-1",
        email: "not-owner@example.com",
        school: null,
      }),
    );

    await expect(SchoolsPage()).rejects.toThrow("forbidden called");
  });

  it("renders the list for the owner, even before any school exists", async () => {
    // The harness always creates a default school; remove it for this row.
    await db.collection("school").deleteMany({});
    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );

    const ui = await SchoolsPage();
    render(ui);

    expect(screen.getByText("Schools")).toBeInTheDocument();
    expect(screen.queryAllByTestId(/^school-row-/)).toHaveLength(0);
  });

  it("links each school row to its detail page", async () => {
    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );
    const { schoolService } = getTestServices();
    const school = await schoolService.createSchool({
      name: "Acme",
      slug: "acme",
      createdBy: "owner-1",
    });

    const ui = await SchoolsPage();
    render(ui);

    const link = screen.getByRole("link", { name: /Acme/ });
    expect(link.getAttribute("href")).toBe(`/admin/schools/${school.id}`);
  });
  it("lists every school A to Z under an All schools count beside an empty right panel", async () => {
    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );
    const { schoolService } = getTestServices();
    for (const [name, slug] of [
      ["Beta", "beta"],
      ["Alpha", "alpha"],
    ]) {
      await schoolService.createSchool({ name, slug, createdBy: "owner-1" });
    }

    const ui = await SchoolsPage();
    render(ui);

    // The harness's default "Test School" is part of the list.
    expect(
      screen.getByRole("heading", { name: "All schools (3)" }),
    ).toBeInTheDocument();
    const names = screen
      .getAllByTestId(/^school-row-/)
      .map((row) => row.textContent);
    expect(names).toEqual([
      expect.stringContaining("Alpha"),
      expect.stringContaining("Beta"),
      expect.stringContaining("Test School"),
    ]);
    expect(
      screen.getByText("Pick a school to see its admins"),
    ).toBeInTheDocument();
  });

  it("says there are no schools yet and still shows the empty right panel", async () => {
    await db.collection("school").deleteMany({});
    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );

    const ui = await SchoolsPage();
    render(ui);

    expect(
      screen.getByRole("heading", { name: "All schools (0)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No schools yet.")).toBeInTheDocument();
    expect(
      screen.getByText("Pick a school to see its admins"),
    ).toBeInTheDocument();
  });

  it("lists two schools with the same name in id order, each with its slug", async () => {
    await db.collection("school").deleteMany({});
    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );
    const { schoolService } = getTestServices();
    const first = await schoolService.createSchool({
      name: "Twin",
      slug: "twin-a",
      createdBy: "owner-1",
    });
    const second = await schoolService.createSchool({
      name: "Twin",
      slug: "twin-b",
      createdBy: "owner-1",
    });
    // Fixed ids in the reverse of insertion order, so only the id tie-break
    // can put the second school first.
    await db
      .collection("school")
      .updateOne({ id: first.id }, { $set: { id: "school-b" } });
    await db
      .collection("school")
      .updateOne({ id: second.id }, { $set: { id: "school-a" } });
    const idOrder = [
      { ...second, id: "school-a" },
      { ...first, id: "school-b" },
    ];

    const ui = await SchoolsPage();
    render(ui);

    const rows = screen.getAllByTestId(/^school-row-/);
    expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual(
      idOrder.map((school) => `school-row-${school.id}`),
    );
    expect(rows[0]).toHaveTextContent(idOrder[0].slug);
    expect(rows[1]).toHaveTextContent(idOrder[1].slug);
  });

  it("offers a Create school card with name and slug fields and says a new school has no admins", async () => {
    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );

    const ui = await SchoolsPage();
    render(ui);

    expect(
      screen.getByRole("heading", { name: "Create school" }),
    ).toBeInTheDocument();
    expect(screen.getByPlaceholderText("School name")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("acme-school")).toBeInTheDocument();
    expect(
      screen.getByText("A new school starts with no admins."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create school" }),
    ).toBeInTheDocument();
  });

  it("puts the Schools title above the two columns, not inside them", async () => {
    signInAs(
      new AdminSession({
        userId: "owner-1",
        email: "owner@example.com",
        school: null,
      }),
      { isAdminEmail: true },
    );

    const ui = await SchoolsPage();
    render(ui);

    const title = screen.getByRole("heading", { level: 1, name: "Schools" });
    const columns = screen
      .getByRole("navigation", { name: "Schools" })
      .closest(".grid");
    expect(columns).not.toBeNull();
    expect(columns).not.toContainElement(title);
  });
});
