import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  decodeAccountAddress,
  verifyConcordiumMessageSignature,
} from "../cloudflare/access-api.js";
import {
  ConcordiumWalletProxy,
  verifyDeliveredSubmission,
  verifyFundedSubmission,
  verifyRefundedSubmission,
  verifyReleasedSubmission,
  type ConcordiumContractAddress,
  type ConcordiumSubmissionStatus,
} from "../server/jobs/concordium-chain";

type Evidence = {
  schema: "pact-trustbond-evidence/v1";
  status: string;
  agreement: {
    jobId: string;
    buyerAccount: string;
    providerAgentId: string;
    providerOwnerAccount: string;
    providerWallet: string;
    amountAtomic: string;
    asset: string;
    network: string;
    termsHash: string;
    fundingDeadline: string;
    deliveryDeadline: string;
    acceptanceWindowSeconds: number;
  };
  contract: ConcordiumContractAddress;
  funding: {
    transactionHash: string;
    blockHash: string;
    eventHex: string;
    receiveName: string;
  };
  deliveryReceipt: {
    message: string;
    signature: unknown;
    outputUri: string;
    outputDigest: string;
    providerOwnerAccount: string;
    accountInfoSnapshot: {
      accountAddress: string;
      accountThreshold: number;
      credentials: Array<{
        index: number;
        threshold: number;
        keys: Array<{ index: number; publicKey: string }>;
      }>;
    };
  } | null;
  delivery: {
    transactionHash: string;
    blockHash: string;
    eventHex: string;
    receiveName: string;
  } | null;
  settlement?: {
    transactionHash: string;
    blockHash: string;
    eventHex: string;
    receiveName: string;
  } | null;
  refund?: {
    transactionHash: string;
    blockHash: string;
    eventHex: string;
    receiveName: string;
  } | null;
};

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function compareEvidence(
  label: string,
  verified: { transactionHash: string; blockHash: string; eventHex: string; receiveName?: string },
  stored: { transactionHash: string; blockHash: string; eventHex: string; receiveName?: string },
) {
  assert(verified.transactionHash.toLowerCase() === stored.transactionHash.toLowerCase(), `${label}: transaction hash mismatch.`);
  assert(verified.blockHash.toLowerCase() === stored.blockHash.toLowerCase(), `${label}: finalized block hash mismatch.`);
  assert(verified.eventHex.toLowerCase() === stored.eventHex.toLowerCase(), `${label}: stored event bytes do not match the finalized chain event.`);
  if (verified.receiveName || stored.receiveName)
    assert(verified.receiveName === stored.receiveName, `${label}: contract entrypoint mismatch.`);
}

async function verifyDeliverable(uri: string, expectedDigest: string) {
  const response = await fetch(uri, { signal: AbortSignal.timeout(30_000) });
  assert(response.ok, `Deliverable URL returned HTTP ${response.status}.`);
  assert(new URL(response.url).protocol === "https:", "Deliverable redirected away from HTTPS.");
  const maxBytes = 50 * 1024 * 1024;
  const declared = Number(response.headers.get("content-length") ?? 0);
  assert(!declared || declared <= maxBytes, "Deliverable exceeds the 50 MB verification limit.");
  assert(response.body, "Deliverable response has no body.");
  const hash = createHash("sha256");
  const reader = response.body.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    assert(total <= maxBytes, "Deliverable exceeds the 50 MB verification limit.");
    hash.update(value);
  }
  const actual = `0x${hash.digest("hex")}`;
  assert(actual === expectedDigest.toLowerCase(), "Downloaded deliverable bytes do not match the provider-signed SHA-256 digest.");
  return { bytes: total, sha256: actual };
}

async function main() {
  const file = process.argv[2];
  if (!file) {
    throw new Error("Usage: pnpm verify:evidence ./pact-evidence.json [--check-deliverable]");
  }
  const evidence = JSON.parse(await readFile(file, "utf8")) as Evidence;
  assert(evidence.schema === "pact-trustbond-evidence/v1", "Unsupported Pact evidence schema.");
  const { agreement, deliveryReceipt, contract } = evidence;
  const expectedIndex = process.env.PACT_ESCROW_CONTRACT_INDEX;
  const expectedSubindex = process.env.PACT_ESCROW_CONTRACT_SUBINDEX ?? "0";
  if (expectedIndex !== undefined) {
    assert(/^\d+$/.test(expectedIndex) && /^\d+$/.test(expectedSubindex), "Expected escrow contract configuration is invalid.");
    assert(contract.index === expectedIndex && contract.subindex === expectedSubindex, "Evidence contract does not match the independently configured escrow instance.");
  }
  assert(["DELIVERED", "RELEASED", "REFUNDED"].includes(evidence.status), "Unsupported Pact evidence status.");
  assert(agreement.network === "concordium-testnet" && agreement.asset === "CCD", "Evidence is not for the Pact Concordium testnet CCD release.");
  assert(Boolean(deliveryReceipt) === Boolean(evidence.delivery), "Delivery receipt and delivery chain evidence must either both exist or both be absent.");
  assert(!(evidence.refund && deliveryReceipt), "A refunded job cannot also contain a completed delivery receipt.");
  if (evidence.status === "RELEASED")
    assert(Boolean(deliveryReceipt && evidence.delivery && evidence.settlement && !evidence.refund), "Released job evidence is incomplete or contradictory.");
  if (evidence.status === "REFUNDED")
    assert(Boolean(evidence.refund && !evidence.settlement && !deliveryReceipt), "Refunded job evidence is incomplete or contradictory.");
  if (evidence.status === "DELIVERED")
    assert(Boolean(deliveryReceipt && evidence.delivery && !evidence.settlement && !evidence.refund), "Delivered job evidence is incomplete or contradictory.");

  if (deliveryReceipt) {
    assert(deliveryReceipt.providerOwnerAccount === agreement.providerOwnerAccount, "Receipt signer does not match the agreement's provider owner.");
    const message = JSON.parse(deliveryReceipt.message) as Record<string, unknown>;
    assert(message.domain === "pact-trustbond-delivery-receipt" && message.version === 1, "Unsupported delivery receipt domain or version.");
    assert(message.network === agreement.network, "Receipt network does not match the agreement.");
    assert(message.jobId === agreement.jobId && message.jobIdHash === sha256Hex(agreement.jobId), "Receipt job identifier commitment is invalid.");
    assert(message.termsHash === agreement.termsHash, "Receipt terms hash does not match the agreement.");
    assert(message.buyerAccount === agreement.buyerAccount, "Receipt buyer does not match the agreement.");
    assert(message.providerAgentId === agreement.providerAgentId, "Receipt provider agent does not match the agreement.");
    assert(message.providerAgentHash === sha256Hex(agreement.providerAgentId), "Receipt provider-agent commitment is invalid.");
    assert(message.providerOwnerAccount === agreement.providerOwnerAccount, "Receipt provider owner does not match the agreement.");
    assert(message.providerWallet === agreement.providerWallet, "Receipt payout wallet does not match the agreement.");
    assert(message.amountMicroCcd === agreement.amountAtomic, "Receipt amount does not match the agreement.");
    assert(message.fundingTransactionHash === evidence.funding.transactionHash, "Receipt is not bound to the recorded funding transaction.");
    assert(message.outputDigest === deliveryReceipt.outputDigest, "Receipt digest does not match the evidence bundle.");
    assert(message.outputUri === deliveryReceipt.outputUri, "Receipt URL does not match the evidence bundle.");
    assert(message.deliveryDeadline === agreement.deliveryDeadline, "Receipt delivery deadline does not match the agreement.");

    const snapshot = deliveryReceipt.accountInfoSnapshot;
    assert(snapshot.accountAddress && /^[0-9a-f]{64}$/i.test(snapshot.accountAddress), "Receipt credential snapshot has an invalid account address.");
    const accountAddress = await decodeAccountAddress(agreement.providerOwnerAccount);
    assert(Buffer.from(accountAddress).toString("hex") === snapshot.accountAddress.toLowerCase(), "Credential snapshot belongs to a different Concordium account.");
    const accountInfo = {
      accountAddress,
      accountThreshold: snapshot.accountThreshold,
      credentials: new Map(snapshot.credentials.map((credential) => [
        credential.index,
        {
          threshold: credential.threshold,
          keys: new Map(credential.keys.map((key) => [
            key.index,
            Uint8Array.from(Buffer.from(key.publicKey, "hex")),
          ])),
        },
      ])),
    };
    const signatureValid = await verifyConcordiumMessageSignature(
      deliveryReceipt.message,
      agreement.providerOwnerAccount,
      deliveryReceipt.signature,
      accountInfo,
    );
    assert(signatureValid, "Provider-owner Concordium signature is invalid.");
  }

  const proxy = new ConcordiumWalletProxy(
    process.env.PACT_CONCORDIUM_WALLET_PROXY_URL ?? "https://wallet-proxy.testnet.concordium.com",
  );

  const fundingStatus = await proxy.submissionStatus(evidence.funding.transactionHash);
  const funding = verifyFundedSubmission(fundingStatus, {
    jobId: agreement.jobId,
    termsHash: agreement.termsHash,
    providerAgentId: agreement.providerAgentId,
    buyerAccount: agreement.buyerAccount,
    providerAccount: agreement.providerWallet,
    providerOwnerAccount: agreement.providerOwnerAccount,
    amountMicroCcd: agreement.amountAtomic,
    contract,
  });
  compareEvidence("Funding", funding, evidence.funding);
  await proxy.blockInfo(funding.blockHash);

  let deliverySummary: string | null = null;
  if (deliveryReceipt && evidence.delivery) {
    const deliveryStatus = await proxy.submissionStatus(evidence.delivery.transactionHash);
    assert(deliveryStatus.sender, "Delivery transaction has no sender.");
    const delivery = verifyDeliveredSubmission(deliveryStatus, {
      jobId: agreement.jobId,
      outputDigest: deliveryReceipt.outputDigest,
      providerAccount: agreement.providerWallet,
      providerOwnerAccount: agreement.providerOwnerAccount,
      senderAccount: deliveryStatus.sender,
      deliveryDeadlineMs: Date.parse(agreement.deliveryDeadline),
      contract,
    });
    compareEvidence("Delivery", delivery, evidence.delivery);
    const deliveryBlock = await proxy.blockInfo(delivery.blockHash);
    assert(Date.parse(deliveryBlock.blockSlotTime) === delivery.chainTimestampMs, "Delivery event timestamp does not match its finalized block time.");
    deliverySummary = "finalized and verified";
  }

  let settlementSummary: string | null = null;
  if (evidence.settlement) {
    assert(Boolean(deliveryReceipt && evidence.delivery), "A provider payout requires verified delivery evidence.");
    const automatic = evidence.settlement.receiveName === "pact_escrow.auto_release";
    assert(automatic || evidence.settlement.receiveName === "pact_escrow.accept", "Unknown settlement entrypoint.");
    const settlementStatus = await proxy.submissionStatus(evidence.settlement.transactionHash);
    assert(settlementStatus.sender, "Settlement transaction has no sender.");
    const settlement = verifyReleasedSubmission(settlementStatus, {
      jobId: agreement.jobId,
      providerAccount: agreement.providerWallet,
      amountMicroCcd: agreement.amountAtomic,
      senderAccount: settlementStatus.sender,
      automatic,
      contract,
    });
    compareEvidence("Settlement", settlement, evidence.settlement);
    await proxy.blockInfo(settlement.blockHash);
    settlementSummary = automatic ? "timeout release" : "buyer acceptance";
  }

  if (evidence.refund) {
    assert(!evidence.settlement, "Evidence cannot contain both a provider payout and a buyer refund.");
    const refundStatus = await proxy.submissionStatus(evidence.refund.transactionHash);
    assert(refundStatus.sender, "Refund transaction has no sender.");
    const refund = verifyRefundedSubmission(refundStatus, {
      jobId: agreement.jobId,
      buyerAccount: agreement.buyerAccount,
      amountMicroCcd: agreement.amountAtomic,
      senderAccount: refundStatus.sender,
      contract,
    });
    compareEvidence("Refund", refund, evidence.refund);
    await proxy.blockInfo(refund.blockHash);
  }

  let deliverable: { bytes: number; sha256: string } | undefined;
  if (process.argv.includes("--check-deliverable")) {
    assert(deliveryReceipt, "This evidence bundle has no deliverable to download.");
    deliverable = await verifyDeliverable(deliveryReceipt.outputUri, deliveryReceipt.outputDigest);
  }

  process.stdout.write(JSON.stringify({
    valid: true,
    jobId: agreement.jobId,
    contractMatchedTrustedConfiguration: expectedIndex !== undefined,
    providerOwnerSignature: deliveryReceipt
      ? "valid against supplied credential snapshot; historical credential ownership unverified"
      : "not applicable to an undelivered refund",
    funding: "finalized and verified",
    delivery: deliverySummary ?? "not applicable",
    settlement: settlementSummary,
    refund: evidence.refund ? "finalized and verified" : null,
    deliverable: deliverable ?? "not downloaded, use --check-deliverable to hash the file",
  }, null, 2) + "\n");
}

main().catch((error) => {
  process.stderr.write(`Evidence verification failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
