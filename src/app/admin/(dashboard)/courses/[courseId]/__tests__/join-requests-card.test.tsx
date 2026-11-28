// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { VisibleCourseJoinRequest } from "src/lib/course-join-request-service";
import { servicesSingletonMockFactory } from "src/tests/render-server-page";
import { describe, expect, it, vi } from "vitest";
import { JoinRequestsCard } from "../(tabs)/join-requests-card";

vi.mock("src/lib/services-singleton", () => servicesSingletonMockFactory());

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
});
