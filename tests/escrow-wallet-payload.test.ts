import { afterEach, expect, it, vi } from "vitest";
import { sendEscrowUpdate } from "../src/pages/workspace/Activity";

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["pact_escrow.fund", "9007199254740993"],
  ["pact_escrow.accept", "0"],
])("passes native wallet values to %s", async (receiveName, amountMicroCcd) => {
  const genesis = "12".repeat(32);
  const sendTransaction = vi.fn().mockResolvedValue("fixture-transaction");
  vi.stubGlobal("window", { concordium: { sendTransaction, getSelectedChain: async () => genesis } });
  const parameters = { job_id: [1, 2, 3] };
  await expect(sendEscrowUpdate("fixture-account", {
    amountMicroCcd, receiveName, contract: { index: "13279", subindex: "0" },
    parameters, schemaBase64: "fixture-schema",
  }, genesis)).resolves.toBe("fixture-transaction");
  expect(sendTransaction).toHaveBeenCalledWith("fixture-account", 2, {
    amount: { microCcdAmount: BigInt(amountMicroCcd) },
    address: { index: 13279n, subindex: 0n },
    receiveName,
    maxContractExecutionEnergy: 50_000n,
  }, receiveName.endsWith(".fund") ? { ...parameters, amount_micro_ccd: BigInt(amountMicroCcd) } : parameters, "fixture-schema", 1);
});
