// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { StudentWordTone } from "src/lib/student-status-words";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "../status-badge.ui";

describe("Feature: StatusBadge maps a status word's tone to a color variant", () => {
  it("should render each tone with its semantic Badge variant", () => {
    const cases = [
      { tone: StudentWordTone.Grey, label: "To do", variant: "secondary" },
      { tone: StudentWordTone.Blue, label: "In progress", variant: "info" },
      {
        tone: StudentWordTone.Amber,
        label: "Submitted — waiting for grades",
        variant: "warning",
      },
      { tone: StudentWordTone.Green, label: "Graded", variant: "success" },
    ];

    for (const { tone, label, variant } of cases) {
      const { unmount } = render(<StatusBadge label={label} tone={tone} />);
      const badge = screen.getByText(label);
      expect(badge.getAttribute("data-variant")).toBe(variant);
      unmount();
    }
  });
});
