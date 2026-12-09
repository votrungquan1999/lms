// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SignedOutMessage } from "../signed-out-message";

const MESSAGE = "You were signed out. Sign in again to save the grade.";

describe("SignedOutMessage inline", () => {
  it("shows the message as a one-line alert with a Sign in link after the text", () => {
    render(
      <SignedOutMessage inline message={MESSAGE} signInHref="/admin/login" />,
    );

    const alert = screen.getByRole("alert");
    expect(alert.tagName).toBe("P");
    expect(alert).not.toHaveClass("bg-destructive/10");
    expect(alert.textContent).toBe(`${MESSAGE} Sign in`);
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/admin/login");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("keeps the red box when not inline", () => {
    render(<SignedOutMessage message={MESSAGE} signInHref="/student/login" />);

    expect(screen.getByRole("alert")).toHaveClass("bg-destructive/10");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/student/login",
    );
  });
});
