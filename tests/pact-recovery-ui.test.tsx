// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { ActivityPage } from "../src/pages/workspace/Activity";
import { Evidence } from "../src/pages/workspace/Evidence";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("recovers a saved funding hash after reload without invoking the wallet", async () => {
  const genesisHash = "aa".repeat(32);
  const transactionHash = "bb".repeat(32);
  const key = `pact:escrow:${genesisHash}:buyer`;
  localStorage.setItem(key, JSON.stringify([{ jobId: "job_saved", stage: "funding", transactionHash }]));
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/config")) return Response.json({ configured: true, genesisHash });
    if (path.endsWith("/session")) return Response.json({ authenticated: true, account: "buyer" });
    if (path.endsWith("/funding/confirm")) {
      expect(JSON.parse(String(init?.body))).toEqual({ transactionHash });
      return Response.json({ status: "pending" });
    }
    return Response.json({ jobs: [] });
  });
  vi.stubGlobal("fetch", fetch);

  render(<MemoryRouter><ActivityPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Verify saved transaction" }));
  await waitFor(() => expect(localStorage.getItem(key)).toBe("[]"));
  expect(fetch.mock.calls.filter(([path]) => path.endsWith("/funding/confirm"))).toHaveLength(1);
});

it("renders a public receipt and a link to its JSON without a wallet session", async () => {
  const transactionHash = "cc".repeat(32);
  const fetch = vi.fn(async () => Response.json({ status: "RELEASED", funding: { transactionHash }, settlement: { transactionHash } }));
  vi.stubGlobal("fetch", fetch);
  render(<MemoryRouter initialEntries={["/app/evidence?job=job_public"]}><Evidence /></MemoryRouter>);

  fireEvent.click(screen.getByRole("button", { name: "Inspect receipt" }));
  expect(await screen.findByRole("heading", { name: "Payout recorded" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Download evidence JSON" }).getAttribute("href")).toBe("/api/evidence/job_public");
  expect(fetch).toHaveBeenCalledTimes(1);
});
