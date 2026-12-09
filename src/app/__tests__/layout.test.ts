import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => {
  const font = () => ({ variable: "", className: "" });
  return { Geist: font, Geist_Mono: font, Inter: font };
});

import { metadata } from "../layout";

describe("root layout metadata", () => {
  it("titles the home page tab with the app name", () => {
    expect(metadata.title).toBe("STEM Venture");
  });
});
