// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { PhotoAnswerBlock } from "src/app/admin/(dashboard)/grading/page-body/answer-pane.ui";
import { describe, expect, it } from "vitest";

describe("PhotoAnswerBlock", () => {
  it("labels a photo answer 'Student answer' with its photos under the label", () => {
    render(
      <PhotoAnswerBlock>
        <p>photo goes here</p>
      </PhotoAnswerBlock>,
    );

    expect(screen.getByText("Student answer")).toBeInTheDocument();
    expect(screen.getByText("photo goes here")).toBeInTheDocument();
  });
});
