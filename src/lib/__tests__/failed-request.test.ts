// @vitest-environment jsdom

import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { forbidden, notFound, redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catchFailedRequest } from "../failed-request";

const offline = new TypeError("Failed to fetch");

describe("Feature: a request that fails becomes the form's own error", () => {
  it("passes the server's own answer through, with the same arguments", async () => {
    const action = vi.fn(async (a: number, b: string) => ({
      success: true,
      message: `${a}${b}`,
    }));

    await expect(
      catchFailedRequest(action, "Not saved.")(1, "x"),
    ).resolves.toEqual({ success: true, message: "1x" });
  });

  it("says to check the internet when the connection dropped", async () => {
    const save = catchFailedRequest(async () => {
      throw offline;
    }, "Not saved.");

    await expect(save()).resolves.toEqual({
      success: false,
      requestFailed: true,
      message: "Not saved. Check your internet and try again.",
    });
  });

  it("uses the caller's own next step for something that must not be sent twice", async () => {
    const create = catchFailedRequest(
      async () => {
        throw offline;
      },
      "The course may not have been created.",
      "look in Courses before trying again",
    );

    await expect(create()).resolves.toMatchObject({
      message:
        "The course may not have been created. Check your internet and look in Courses before trying again.",
    });
  });

  it("does not blame the internet when the server answered with a crash", async () => {
    const save = catchFailedRequest(async () => {
      throw new Error("An error occurred in the Server Components render.");
    }, "Not saved.");

    await expect(save()).resolves.toMatchObject({
      message: "Not saved. Please try again.",
    });
  });

  it("asks for a reload when the page is older than the running app", async () => {
    const save = catchFailedRequest(async () => {
      throw new UnrecognizedActionError("Server Action not found");
    }, "Not saved.");

    await expect(save()).resolves.toMatchObject({
      message:
        "Not saved. This page is out of date. Copy anything you typed, then reload it.",
    });
  });

  describe("Next.js's own signals", () => {
    beforeEach(() => vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true"));
    afterEach(() => vi.unstubAllEnvs());

    it.each([
      ["redirect", () => redirect("/student/login"), /NEXT_REDIRECT/],
      ["notFound", () => notFound(), /NEXT_HTTP_ERROR_FALLBACK;404/],
      ["forbidden", () => forbidden(), /NEXT_HTTP_ERROR_FALLBACK;403/],
    ])("lets %s through", async (_name, signal, thrown) => {
      const action = catchFailedRequest(async () => signal(), "Not saved.");

      await expect(action()).rejects.toThrow(thrown);
    });
  });
});
