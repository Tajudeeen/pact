// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { App } from "../src/App";

afterEach(cleanup);

describe("Pact agent-work routes", () => {
  it("redirects /app to the workspace overview", async () => {
    render(<MemoryRouter initialEntries={["/app"]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Workspace" })).toBeDefined();
    expect(screen.getByRole("navigation", { name: "Workspace navigation" })).toBeDefined();
  });

  it.each([
    ["/app/agents", "Provider agents"],
    ["/app/verification", "Identity"],
    ["/app/payments", "Escrow"],
    ["/app/activity", "Jobs & evidence"],
    ["/app/evidence", "Build evidence"],
    ["/app/settings", "Settings"],
  ])("renders the %s workspace route", async (path, heading) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: heading })).toBeDefined();
  });

  it("routes the legacy evidence URL to the current jobs and evidence page", async () => {
    render(<MemoryRouter initialEntries={["/evidence"]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Jobs & evidence" })).toBeDefined();
  });

  it("keeps unknown public routes on the public homepage", async () => {
    render(<MemoryRouter initialEntries={["/unknown"]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: /agents can do the work/i })).toBeDefined();
  });
});
