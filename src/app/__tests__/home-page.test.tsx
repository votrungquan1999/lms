// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Home from "../page";

describe("Home page", () => {
  it("names the app and offers a student and a teacher sign in", () => {
    render(<Home />);

    expect(
      screen.getByRole("heading", { level: 1, name: "STEM Venture" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Teacher")).toBeInTheDocument();
    expect(
      screen.getByText("Sign in with your school Google account."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Student sign in" }),
    ).toHaveAttribute("href", "/student/login");
    expect(
      screen.getByRole("link", { name: "Teacher sign in" }),
    ).toHaveAttribute("href", "/admin/login");
  });
});
