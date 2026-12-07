// Start the built frontend with vite preview before running this script.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const origin = process.env.PACT_BROWSER_URL ?? "http://127.0.0.1:4173";
const output = "test-results/browser-smoke";
const token = "123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const browser = await chromium.launch({
  executablePath: process.env.PACT_CHROMIUM_PATH || undefined,
});
await mkdir(output, { recursive: true });

try {
  for (const [name, width, height] of [
    ["desktop", 1440, 900],
    ["tablet", 768, 1024],
    ["mobile", 390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let registryUnavailable = true;
    let signedIn = false;
    let reviewing = false;
    const buyer = "fixture-buyer";
    const provider = "fixture-provider";
    const deadline = new Date(Date.now() + 86_400_000).toISOString();
    const transactionHash = "ab".repeat(32);
    const evidence = { transactionHash, blockHash: "cd".repeat(32), verifiedAt: deadline };
    const agreement = {
      jobId: "fixture-job",
      buyerAccount: buyer,
      providerAgentId: token,
      providerOwnerAccount: provider,
      providerWallet: provider,
      serviceDescription: "Test research report",
      amountAtomic: "1000000",
      termsHash: "0x" + "12".repeat(32),
      fundingDeadline: deadline,
      deliveryDeadline: deadline,
    };
    const jobs = [
      { status: "CREATED", agreement, events: [], ownerAuthorization: { account: provider } },
      {
        status: "RELEASED",
        events: [],
        agreement: { ...agreement, jobId: "fixture-completed-job" },
        ownerAuthorization: { account: provider },
        fundingEvidence: evidence,
        deliveryEvidence: evidence,
        settlementEvidence: evidence,
        deliveryReceipt: { outputUri: "https://example.org/report.md" },
      },
    ];
    await page.route("**/api/**", (route) => {
      switch (new URL(route.request().url()).pathname) {
        case "/api/health":
          return route.fulfill({ json: { status: "ok", storage: "ready" } });
        case "/api/jobs/auth/session":
          return route.fulfill({ json: { authenticated: signedIn, account: signedIn ? (reviewing ? provider : buyer) : null } });
        case "/api/jobs":
          return route.fulfill({ json: { jobs } });
        case `/api/jobs/provider/${token}`:
          return route.fulfill({ json: { jobs: [{ ...jobs[1], agreement: { ...jobs[1].agreement, jobId: "fixture-provider-complete" } }] } });
        case "/api/jobs/fixture-shared-job":
          return route.fulfill({ json: { job: { ...jobs[0], agreement: { ...jobs[0].agreement, jobId: "fixture-shared-job" }, ownerAuthorization: undefined } } });
        case "/api/jobs/escrow/config":
          return route.fulfill({ json: { configured: true, contract: { index: "13279", subindex: "0" }, genesisHash: "12".repeat(32) } });
        case `/api/agents/${token}`:
          return registryUnavailable
            ? route.fulfill({ status: 503, json: { message: "Registry temporarily unavailable." } })
            : route.fulfill({ json: { agent: { tokenAddress: token, status: "Active", ownerAccount: provider, agentWallet: provider } } });
        default:
          return route.fulfill({ status: 404, json: { code: "UNKNOWN_TEST_ROUTE" } });
      }
    });

    await page.goto(origin);
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.screenshot({ path: `${output}/${name}-landing.png` });
    await page.getByRole("main").getByRole("link", { name: "Open workspace" }).first().click();
    await page.waitForURL("**/app/overview");
    await page.getByRole("heading", { name: "Start here" }).waitFor();
    const nav = page.getByRole("navigation", { name: "Workspace navigation" });
    const trigger = page.getByRole("button", { name: "Open navigation" });
    if (name === "mobile") {
      assert.equal(await nav.isVisible(), false);
      await trigger.click();
      await nav.waitFor();
      await page.keyboard.press("Escape");
      await nav.waitFor({ state: "hidden" });
      assert.equal(await trigger.evaluate((button) => button === document.activeElement), true);
      await trigger.click();
    }
    await nav.getByRole("link", { name: "Jobs" }).click();
    await page.getByRole("heading", { name: "Connect to view your jobs" }).waitFor();
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await page.getByText(/Wallet for Web was not detected/).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: "Connect to view your jobs" }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `${output}/${name}-jobs.png` });

    if (name === "mobile") await trigger.click();
    await nav.getByRole("link", { name: "Provider agents" }).click();
    await page.getByLabel("CIS-8004 token address").fill(token);
    await page.getByRole("button", { name: "Inspect agent" }).click();
    await page.getByRole("alert").getByText("Registry temporarily unavailable.").waitFor();
    registryUnavailable = false;
    await page.getByRole("button", { name: "Inspect agent" }).click();
    await page.getByText("Registry result").waitFor();
    signedIn = true;
    await page.getByRole("link", { name: "Create job for this provider" }).click();
    const providerField = page.getByLabel("Provider CIS-8004 token address", { exact: true });
    await providerField.waitFor();
    assert.equal(await providerField.inputValue(), token);
    await page.getByText("Buyer · Fund the escrow.").waitFor();
    assert.equal(await page.getByText("Finalized Concordium evidence (3)").count(), 0);
    await page.getByRole("button", { name: /Job history/ }).click();
    await page.getByRole("heading", { name: "Job history" }).waitFor();
    await page.getByText("Buyer · Paid").waitFor();
    await page.getByText("Finalized Concordium evidence (3)").click();
    assert.equal(await page.getByText(transactionHash, { exact: true }).count(), 3);
    assert.equal(
      await page.getByRole("link", { name: "Open portable evidence bundle" }).getAttribute("href"),
      "/api/evidence/fixture-completed-job",
    );
    await page.getByRole("navigation", { name: "Job views" }).getByRole("button", { name: "Provider inbox" }).click();
    await page.getByLabel("Your provider CIS-8004 token address").fill(token);
    await page.getByRole("button", { name: "Load jobs" }).click();
    await page.getByText("No active jobs for this agent.", { exact: false }).waitFor();
    await page.getByRole("button", { name: /Job history/ }).click();
    await page.getByText("Provider · Paid").waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (name === "mobile") await trigger.click();
    await nav.getByRole("link", { name: "Build evidence" }).click();
    await page.getByRole("heading", { name: "Build evidence" }).waitFor();
    for (const label of ["Identity", "Escrow", "Settings"]) {
      if (name === "mobile") await trigger.click();
      await nav.getByRole("link", { name: label, exact: true }).click();
      await page.getByRole("heading", { name: label, exact: true, level: 1 }).waitFor();
      if (label === "Escrow") await page.getByText("Testnet escrow configured").waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} overflows`);
    }
    reviewing = true;
    await page.goto(`${origin}/app/activity?review=fixture-shared-job`);
    await page.getByRole("heading", { name: "Review shared agreement" }).waitFor();
    await page.getByRole("button", { name: "Sign job authorization" }).waitFor();
    assert.equal(await page.getByLabel("Your provider CIS-8004 token address").count(), 0);
    await page.getByRole("button", { name: "Back to provider inbox" }).click();
    await page.getByLabel("Your provider CIS-8004 token address").waitFor();
    assert.deepEqual(errors, []);
    console.log(`PASS ${name} ${width}×${height}: all workspace routes, wallet unavailable, registry retry, provider handoff, configured escrow`);
    await page.close();
  }
} finally {
  await browser.close();
}
