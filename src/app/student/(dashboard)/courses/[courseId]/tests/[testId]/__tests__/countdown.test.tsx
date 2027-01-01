// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestCountdown } from "../countdown.state";

// `useNow()` is the trusted rAF subscription; controlling it directly keeps the
// countdown's derivation + formatting deterministic (no rAF-frame granularity).
let mockNow = 0;
vi.mock("src/hooks/use-now", () => ({
  useNow: () => mockNow,
}));

const { submitTestActionSpy } = vi.hoisted(() => ({
  submitTestActionSpy: vi.fn(),
}));
vi.mock("../actions", () => ({
  submitTestAction: submitTestActionSpy,
}));

const DEADLINE = 1_000_000;

describe("TestCountdown — display", () => {
  beforeEach(() => {
    mockNow = 0;
    submitTestActionSpy.mockReset();
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("shows the remaining time and decreases it as the clock advances", () => {
    // Given a deadline 10 minutes ahead of the current instant.
    mockNow = DEADLINE - 10 * 60 * 1000;
    const { rerender } = render(
      <TestCountdown
        deadlineMs={DEADLINE}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // Then it starts at 10:00.
    expect(screen.getByText("10:00")).toBeInTheDocument();

    // When the clock advances by one minute.
    mockNow = DEADLINE - 9 * 60 * 1000;
    rerender(
      <TestCountdown
        deadlineMs={DEADLINE}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // Then the countdown reads 09:00.
    expect(screen.getByText("09:00")).toBeInTheDocument();
  });

  it("floors at 00:00 once the deadline has passed", () => {
    // Given the current instant is already past the deadline.
    mockNow = DEADLINE + 5_000;
    render(
      <TestCountdown
        deadlineMs={DEADLINE}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // Then it shows 00:00 rather than a negative value.
    expect(screen.getByText("00:00")).toBeInTheDocument();
  });

  it("rolls over to h:mm:ss once the remaining time is an hour or more", () => {
    // Given a 90-minute test that just started.
    mockNow = DEADLINE - 90 * 60 * 1000;
    render(
      <TestCountdown
        deadlineMs={DEADLINE}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // Then it shows the hour digit, not a bare 90:00.
    expect(screen.getByText("1:30:00")).toBeInTheDocument();
  });

  it("stays mm:ss one second below the hour boundary", () => {
    // Given 3599 seconds remaining.
    mockNow = DEADLINE - 3599 * 1000;
    render(
      <TestCountdown
        deadlineMs={DEADLINE}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // Then it does not roll over yet.
    expect(screen.getByText("59:59")).toBeInTheDocument();
  });

  it("rolls over exactly at the hour boundary", () => {
    // Given exactly 3600 seconds remaining.
    mockNow = DEADLINE - 3600 * 1000;
    render(
      <TestCountdown
        deadlineMs={DEADLINE}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // Then it shows the hour digit.
    expect(screen.getByText("1:00:00")).toBeInTheDocument();
  });
});

describe("TestCountdown — spoken label", () => {
  it("names the time left and the full limit, and shows the digits with 'left'", () => {
    // Given 31 minutes 20 seconds left of a 90-minute limit
    mockNow = DEADLINE - (31 * 60 + 20) * 1000;

    // When the countdown renders
    render(
      <TestCountdown
        deadlineMs={DEADLINE}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={90}
      />,
    );

    // Then the timer speaks both numbers and shows "31:20 left"
    const timer = screen.getByRole("timer");
    expect(timer).toHaveAccessibleName(
      "Time left 31 minutes 20 seconds, of 1 hour 30 minutes",
    );
    expect(timer).toHaveTextContent("31:20 left");
  });
});

describe("TestCountdown — auto-submit at zero", () => {
  beforeEach(() => {
    mockNow = 0;
    submitTestActionSpy.mockReset();
    submitTestActionSpy.mockResolvedValue({ success: true, message: "" });
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("submits the test once the deadline arrives, not before", () => {
    // Given a timed test with a deadline 60 seconds out.
    const deadlineMs = Date.now() + 60_000;
    render(
      <TestCountdown
        deadlineMs={deadlineMs}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // Then nothing is submitted before the deadline.
    vi.advanceTimersByTime(59_000);
    expect(submitTestActionSpy).not.toHaveBeenCalled();

    // When the deadline arrives.
    vi.advanceTimersByTime(1_000);

    // Then the test is submitted exactly once.
    expect(submitTestActionSpy).toHaveBeenCalledTimes(1);
  });

  it("carries the school the page was opened in, so a stale tab's auto-submit is refused", () => {
    // Given a timed test opened under school-a.
    const deadlineMs = Date.now() + 1_000;
    render(
      <TestCountdown
        deadlineMs={deadlineMs}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // When the deadline arrives.
    vi.advanceTimersByTime(1_000);

    // Then the auto-submit form names that school.
    const formData = submitTestActionSpy.mock.calls[0][1] as FormData;
    expect(formData.get("expectedSchoolId")).toBe("school-a");
  });
});

describe("TestCountdown — signed-out auto-submit", () => {
  beforeEach(() => {
    mockNow = 0;
    submitTestActionSpy.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells the student they were signed out, with a Sign in link that opens a new tab", async () => {
    // Given the auto-submit comes back signed out.
    submitTestActionSpy.mockResolvedValue({
      success: false,
      signedOut: true,
      message: "You were signed out. Sign in again to submit the test.",
    });
    render(
      <TestCountdown
        deadlineMs={Date.now() + 1_000}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // When the deadline arrives.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    // Then the signed-out message shows with a Sign in link that keeps this tab.
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You were signed out. Sign in again to submit the test.",
    );
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/student/login");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("shows no message when the auto-submit goes through", async () => {
    // Given the auto-submit succeeds.
    submitTestActionSpy.mockResolvedValue({
      success: true,
      message: "Test submitted for grading",
    });
    render(
      <TestCountdown
        deadlineMs={Date.now() + 1_000}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // When the deadline arrives.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    // Then nothing is announced.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("tells the student to reload when the auto-submit cannot reach the server", async () => {
    // Given the internet is down when time runs out.
    submitTestActionSpy.mockRejectedValue(new TypeError("Failed to fetch"));
    render(
      <TestCountdown
        deadlineMs={Date.now() + 1_000}
        testId="t-1"
        courseId="c-1"
        schoolId="school-a"
        timeLimitMinutes={45}
      />,
    );

    // When the deadline arrives.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    // Then the student knows what happened and what to do.
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Time is up. Your saved answers are kept, but the server could not be reached. Check your internet and reload this page.",
    );
  });
});
