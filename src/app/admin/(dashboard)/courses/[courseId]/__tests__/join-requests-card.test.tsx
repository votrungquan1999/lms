// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { VisibleCourseJoinRequest } from "src/lib/course-join-request-service";
import { servicesSingletonMockFactory } from "src/tests/render-server-page";
import { describe, expect, it, vi } from "vitest";
import { approveJoinRequestAction } from "../../../join-requests/actions";
import {
  ApprovedNotice,
  ApprovedNoticeProvider,
} from "../../../join-requests/approved-notice.state";
import { JoinRequestsCard } from "../(tabs)/join-requests-card";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());
vi.mock("../../../join-requests/actions", () => ({
  approveJoinRequestAction: vi.fn(),
  rejectJoinRequestAction: vi.fn(),
}));

function request(
  id: string,
  name: string,
  username: string,
): VisibleCourseJoinRequest {
  return {
    id,
    studentName: name,
    studentUsername: username,
    courseId: "c-1",
    courseTitle: "Course",
    requestedAt: new Date("2026-01-01T00:00:00Z"),
  };
}

describe("Feature: course Students tab join requests card", () => {
  it("names each row's buttons after its student, with the @username so namesakes differ", () => {
    // Given: two waiting requests from students with the same name
    const now = new Date("2026-01-02T00:00:00Z");

    // When: the card renders
    render(
      <JoinRequestsCard
        requests={[
          request("r-1", "Sam", "sam1"),
          request("r-2", "Sam", "sam2"),
        ]}
        now={now}
      />,
    );

    // Then: every button carries its own student's name and @username
    for (const username of ["sam1", "sam2"]) {
      expect(
        screen.getByRole("button", { name: `Approve Sam (@${username})` }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: `Reject Sam (@${username})` }),
      ).toBeInTheDocument();
    }
  });

  it("says how long ago each request was made", () => {
    // Given: a request made a day before the card renders
    const now = new Date("2026-01-02T00:00:00Z");

    // When: the card renders
    render(
      <JoinRequestsCard requests={[request("r-1", "Sam", "sam1")]} now={now} />,
    );

    // Then: the row meta reads "Asked" plus the relative time
    expect(screen.getByText("Asked 1 day ago")).toBeInTheDocument();
  });

  it("keeps saying who is in the course after their row is gone", async () => {
    // Given two waiting requests and a successful approval
    vi.mocked(approveJoinRequestAction).mockResolvedValue({
      success: true,
      message: "Request approved.",
    });
    const now = new Date("2026-01-02T00:00:00Z");
    const requests = [
      request("r-1", "Sam", "sam1"),
      request("r-2", "Kim", "kim1"),
    ];
    const { rerender } = render(
      <ApprovedNoticeProvider>
        <ApprovedNotice />
        <JoinRequestsCard requests={requests} now={now} />
      </ApprovedNoticeProvider>,
    );
    expect(screen.queryByText(/is in the course now/)).not.toBeInTheDocument();

    // When Sam is approved and the page refreshes without Sam's row
    await userEvent.click(
      screen.getByRole("button", { name: "Approve Sam (@sam1)" }),
    );
    rerender(
      <ApprovedNoticeProvider>
        <ApprovedNotice />
        <JoinRequestsCard requests={[requests[1]]} now={now} />
      </ApprovedNoticeProvider>,
    );

    // Then the line naming Sam stays
    expect(await screen.findByText("Sam is in the course now.")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Approve Sam (@sam1)" }),
    ).not.toBeInTheDocument();
  });
});
