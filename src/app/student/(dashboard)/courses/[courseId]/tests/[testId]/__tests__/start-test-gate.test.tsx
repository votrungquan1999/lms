// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StartTestGate } from "../start-test-gate";

const { startTest } = vi.hoisted(() => ({ startTest: vi.fn() }));
vi.mock("../actions", () => ({ startTest }));

afterEach(() => {
  vi.clearAllMocks();
});

describe("StartTestGate", () => {
  it("reads the retry sentence when the start request itself fails, and lets the student press Start test again", async () => {
    // Given a start request that is rejected, as when the network drops
    startTest.mockRejectedValueOnce(new Error("Failed to fetch"));
    render(
      <StartTestGate
        testId="t1"
        courseId="c1"
        courseTitle="Algebra"
        title="Quiz"
        description={null}
        badge={null}
        questionCount={3}
        typeBreakdown="3 written"
        timeLimitMinutes={30}
        schoolId="s1"
      />,
    );

    // When the student presses Start test
    await userEvent.click(screen.getByRole("button", { name: "Start test" }));

    // Then the sentence shows and the button is usable again
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Failed to start test. Please press Start test again.",
    );
    expect(screen.getByRole("button", { name: "Start test" })).toBeEnabled();
  });
});
