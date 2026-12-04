// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { App } from "../src/App";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockFetchWith(responses: Record<string, unknown>) {
  const fetchMock = vi.fn(async (input: string) => {
    const path = String(input).replace(/^\/api/, "");
    return Response.json(responses[path] ?? { ok: true });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Workspace health honesty", () => {
  it("reports API health separately from authenticated job access", async () => {
    mockFetchWith({
      "/health": { status: "ok", storage: "ready" },
      "/jobs/auth/session": { authenticated: false },
    });
    render(<MemoryRouter initialEntries={["/app/overview"]}><App /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText("Pact API is responding and its configured storage is available")).toBeDefined();
      expect(screen.getByText("Job API is responding. Sign in with Concordium to access private job records.")).toBeDefined();
    });
    expect(screen.getAllByText("Ready")).toHaveLength(2);
    expect(screen.queryByText(/payment successful/i)).toBeNull();
  });

  it("shows API dependencies as limited when storage is not ready", async () => {
    mockFetchWith({
      "/health": { status: "degraded", storage: "unavailable" },
      "/jobs/auth/session": { authenticated: false },
    });
    render(<MemoryRouter initialEntries={["/app/overview"]}><App /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText("Pact API responded, but its health payload reports a dependency issue")).toBeDefined();
    });
    expect(screen.getByText("Not configured")).toBeDefined();
  });
});

describe("Workspace mobile navigation keyboard behavior", () => {
  it("opens, closes with Escape, and returns focus to the trigger", async () => {
    render(<MemoryRouter initialEntries={["/app/overview"]}><App /></MemoryRouter>);
    const trigger = screen.getByRole("button", { name: "Open navigation" });
    await act(async () => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const close = await screen.findByRole("button", { name: "Close navigation" });
    expect(document.activeElement).toBe(close);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });
});
