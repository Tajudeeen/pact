// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { App } from "../src/App";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Pact agent-work routes", () => {
  it("redirects /app to the workspace overview", async () => {
    render(<MemoryRouter initialEntries={["/app"]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Workspace" })).toBeDefined();
    expect(screen.getByRole("navigation", { name: "Workspace navigation" })).toBeDefined();
  });

  it.each([
    ["/app/agents", "Agents"],
    ["/app/verification", "Identity"],
    ["/app/payments", "Escrow"],
    ["/app/activity", "Jobs"],
    ["/app/evidence", "Build evidence"],
    ["/app/settings", "Settings"],
  ])("renders the %s workspace route", async (path, heading) => {
    render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: heading })).toBeDefined();
  });

  it("routes the legacy evidence URL to the current jobs and evidence page", async () => {
    render(<MemoryRouter initialEntries={["/evidence"]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Jobs" })).toBeDefined();
  });

  it("keeps unknown public routes on the public homepage", async () => {
    render(<MemoryRouter initialEntries={["/unknown"]}><App /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: /verifiable deals/i, level: 1 })).toBeDefined();
  });

  it("requires each buyer agreement’s timeout disclosure to be acknowledged before funding", async () => {
    const deadline = new Date(Date.now() + 86_400_000).toISOString();
    const jobs = ["a", "b"].map((id) => ({
      status: "CREATED",
      ownerAuthorization: {},
      events: [],
      agreement: {
        jobId: id, buyerAccount: "buyer", providerAgentId: "provider",
        serviceDescription: "Review a sample report", amountAtomic: "1000000",
        termsHash: id, fundingDeadline: deadline, deliveryDeadline: deadline,
      },
    }));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(
      url.endsWith("/escrow/config") ? { configured: true, genesisHash: "12".repeat(32) } :
      url.endsWith("/auth/session") ? { authenticated: true, account: "buyer" } :
      { jobs },
    )));
    render(<MemoryRouter initialEntries={["/app/activity"]}><App /></MemoryRouter>);
    const buttons = await screen.findAllByRole<HTMLButtonElement>("button", { name: "Fund escrow" });
    expect(buttons.every((button) => button.disabled)).toBe(true);
    fireEvent.click(screen.getAllByRole("checkbox", { name: /timeout payout/ })[0]!);
    expect(buttons[0]?.disabled).toBe(false);
    expect(buttons[1]?.disabled).toBe(true);
  });

});
