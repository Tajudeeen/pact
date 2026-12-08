import { readSubmittedEscrow, type SubmittedEscrow } from "../../access/submitted-escrow";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { Activity, Bot, CheckCircle2, CircleAlert, LoaderCircle, Plus, RefreshCw, ShieldCheck, Wallet } from "lucide-react";

type WalletApi = {
  connect(): Promise<string>;
  signMessage(account: string, message: string): Promise<unknown>;
  getSelectedChain?(): Promise<string | undefined>;
  sendTransaction?(
    account: string,
    type: number,
    payload: Record<string, unknown>,
    parameters: Record<string, unknown>,
    schema: string,
    schemaVersion?: number,
  ): Promise<string>;
};
declare global {
  interface Window {
    concordium?: WalletApi;
  }
}

type Job = {
  agreement: {
    jobId: string;
    buyerAccount: string;
    providerAgentId: string;
    providerOwnerAccount: string;
    providerWallet: string;
    serviceDescription: string;
    amountAtomic: string;
    asset: "CCD";
    network: "concordium-testnet";
    termsHash: string;
    fundingDeadline: string;
    deliveryDeadline: string;
    acceptanceWindowSeconds: number;
  };
  status: string;
  createdAt: string;
  acceptanceDeadline?: string;
  events: Array<{ type: string; at: string; reference?: string }>;
  fundingSubmission?: { transactionHash: string; submittedAt: string };
  fundingEvidence?: { transactionHash: string; blockHash: string; verifiedAt: string };
  deliveryReceipt?: { outputUri: string; outputDigest: string; providerOwnerAccount: string; signedAt: string };
  deliverySubmission?: { transactionHash: string; submittedAt: string };
  deliveryEvidence?: { transactionHash: string; blockHash: string; verifiedAt: string };
  settlementSubmission?: { transactionHash: string; submittedAt: string; mode: "accept" | "auto_release" };
  settlementEvidence?: { transactionHash: string; blockHash: string; verifiedAt: string };
  refundSubmission?: { transactionHash: string; submittedAt: string };
  refundEvidence?: { transactionHash: string; blockHash: string; verifiedAt: string };
  ownerAuthorization?: {
    account: string;
    agentId: string;
    providerWallet: string;
    termsHash: string;
    verifiedAt: string;
    challengeId: string;
  };
};

function JobId({ id }: { id: string }) {
  const [feedback, setFeedback] = useState("");
  return (
    <div className="workspace-job-id">
      <span>Job ID <code>{id}</code></span>
      <button type="button" className="workspace-inline-action" onClick={async () => {
        try {
          await navigator.clipboard.writeText(id);
          setFeedback("Job ID copied.");
        } catch {
          setFeedback("Copy unavailable. Select the full job ID above.");
        }
      }}>Copy job ID</button>
      <span role="status">{feedback}</span>
    </div>
  );
}

type JobsView = "buyer" | "provider" | "history";

function isHistoricalJob(job: Job) {
  return job.status === "RELEASED" || job.status === "REFUNDED" ||
    (job.status === "CREATED" && !job.fundingSubmission && Date.now() > Date.parse(job.agreement.fundingDeadline));
}

function historyDate(job: Job) {
  return job.settlementEvidence?.verifiedAt ?? job.refundEvidence?.verifiedAt ?? job.agreement.fundingDeadline;
}

function jobNextStep(job: Job, configured: boolean) {
  if (job.status === "RELEASED") return "Complete. The provider payout is finalized.";
  if (job.status === "REFUNDED") return "Complete. The buyer refund is finalized.";
  if (job.fundingSubmission && !job.fundingEvidence) return "Buyer · Verify the funding transaction after finality.";
  if (job.deliverySubmission && !job.deliveryEvidence) return "Provider · Verify the delivery transaction after finality.";
  if (job.settlementSubmission && !job.settlementEvidence) return "Wait for the settlement transaction to finalize.";
  if (job.refundSubmission && !job.refundEvidence) return "Buyer · Verify the refund transaction after finality.";
  if (job.status === "CREATED") {
    if (Date.now() > Date.parse(job.agreement.fundingDeadline)) return "The funding deadline has passed.";
    if (!job.ownerAuthorization) return "Provider owner · Sign the agreement in Provider inbox.";
    return configured ? "Buyer · Fund the escrow." : "Funding is paused until escrow is available.";
  }
  if (job.status === "FUNDED") {
    if (Date.now() > Date.parse(job.agreement.deliveryDeadline)) return "Buyer · Request a refund if delivery was missed.";
    return job.deliveryReceipt ? "Provider · Submit the signed delivery on-chain." : "Provider owner · Sign the delivery receipt.";
  }
  if (job.status === "DELIVERED") {
    return job.acceptanceDeadline && Date.now() > Date.parse(job.acceptanceDeadline)
      ? "Buyer or provider · Trigger the timeout release."
      : "Buyer · Review the deliverable and accept it to release payment.";
  }
  return "Check the agreement and its latest transaction status.";
}

function JobEvidence({ job }: { job: Job }) {
  const entries = [
    ["Funding", job.fundingEvidence],
    ["Delivery", job.deliveryEvidence],
    ["Payout", job.settlementEvidence],
    ["Refund", job.refundEvidence],
  ] as const;
  const finalized = entries.filter(([, evidence]) => evidence);
  if (!finalized.length) return null;
  const bundleAvailable = (job.deliveryReceipt && job.deliveryEvidence) || job.refundEvidence;
  return (
    <details className="workspace-job-hash">
      <summary>Finalized Concordium evidence ({finalized.length})</summary>
      <dl className="workspace-provider-details">
        {finalized.map(([label, evidence]) => evidence && (
          <div key={label}>
            <dt>{label} transaction</dt>
            <dd><code>{evidence.transactionHash}</code></dd>
            <dt>Finalized block</dt>
            <dd><code>{evidence.blockHash}</code></dd>
          </div>
        ))}
      </dl>
      {bundleAvailable && (
        <a className="workspace-deliverable-link" href={`/app/evidence?job=${encodeURIComponent(job.agreement.jobId)}`}>
          Open portable evidence bundle
        </a>
      )}
    </details>
  );
}

type Session = { authenticated: boolean; account: string | null };
type ApiError = { code?: string; message?: string };
type PreparedEscrowCall = {
  contract: { index: string; subindex: string };
  schemaBase64: string;
  amountMicroCcd: string;
  receiveName: string;
  parameters: Record<string, unknown>;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const payload = await response.json().catch(() => ({})) as T & ApiError;
  if (!response.ok) throw Object.assign(new Error(payload.message || payload.code || `Request failed (${response.status})`), { code: payload.code });
  return payload;
}

export function ccdToAtomic(value: string): string {
  const match = /^(\d+)(?:[.](\d{1,6}))?$/.exec(value.trim());
  if (!match) throw new Error("Enter a valid CCD amount with up to six decimal places.");
  const whole = BigInt(match[1]!);
  const fraction = BigInt((match[2] ?? "").padEnd(6, "0") || "0");
  const atomic = whole * 1_000_000n + fraction;
  if (atomic <= 0n || atomic > 18_446_744_073_709_551_615n)
    throw new Error("CCD amount is outside the supported contract range.");
  return atomic.toString();
}

function formatAmount(value: string) {
  const amount = BigInt(value);
  const whole = amount / 1_000_000n;
  const fraction = (amount % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction} CCD` : `${whole} CCD`;
}

function short(value: string) {
  return value.length > 18 ? `${value.slice(0, 9)}…${value.slice(-6)}` : value;
}

export async function sendEscrowUpdate(
  account: string,
  prepared: PreparedEscrowCall,
  expectedGenesisHash: string,
): Promise<string> {
  const wallet = window.concordium;
  if (!wallet?.sendTransaction) throw new Error("This Concordium Wallet version does not support smart-contract transactions.");
  if (!wallet.getSelectedChain) throw new Error("This Concordium Wallet version cannot confirm the selected network.");
  const selectedGenesisHash = await wallet.getSelectedChain();
  if (!selectedGenesisHash || !expectedGenesisHash || selectedGenesisHash.toLowerCase() !== expectedGenesisHash.toLowerCase())
    throw new Error("Switch Concordium Wallet to the Pact Concordium testnet before sending this transaction.");
  const parameters = { ...prepared.parameters };
  if (prepared.receiveName === "pact_escrow.fund")
    parameters.amount_micro_ccd = BigInt(prepared.amountMicroCcd);
  return wallet.sendTransaction(
    account,
    2,
    {
      amount: { microCcdAmount: BigInt(prepared.amountMicroCcd) },
      address: {
        index: BigInt(prepared.contract.index),
        subindex: BigInt(prepared.contract.subindex),
      },
      receiveName: prepared.receiveName,
      maxContractExecutionEnergy: 50_000n,
    },
    parameters,
    prepared.schemaBase64,
    1,
  );
}

export function ActivityPage() {
  const [searchParams] = useSearchParams();
  const requestedProvider = searchParams.get("provider") ?? "";
  const prefilledProvider = /^[1-9A-HJ-NP-Za-km-z]{20,80}$/.test(requestedProvider) ? requestedProvider : "";
  const [session, setSession] = useState<Session>({ authenticated: false, account: null });
  const [jobs, setJobs] = useState<Job[]>([]);
  const [view, setView] = useState<JobsView>("buyer");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCreate, setShowCreate] = useState(Boolean(prefilledProvider));
  const [providerAgentId, setProviderAgentId] = useState(prefilledProvider);
  const [serviceDescription, setServiceDescription] = useState("");
  const pendingCreate = useRef<{ draft: string; key: string; body: string } | null>(null);
  const [amountCcd, setAmountCcd] = useState("1");
  const [fundingHours, setFundingHours] = useState("24");
  const [deliveryDays, setDeliveryDays] = useState("3");
  const [acceptanceHours, setAcceptanceHours] = useState("24");
  const [providerLookup, setProviderLookup] = useState("");
  const [providerJobs, setProviderJobs] = useState<Job[]>([]);
  const [providerLoading, setProviderLoading] = useState(false);
  const [providerLoaded, setProviderLoaded] = useState(false);
  const [fundingAcknowledgments, setFundingAcknowledgments] = useState<Record<string, boolean>>({});
  const [escrowConfigured, setEscrowConfigured] = useState<boolean | null>(null);
  const [escrowGenesisHash, setEscrowGenesisHash] = useState("");
  const [deliveryUris, setDeliveryUris] = useState<Record<string, string>>({});
  const [deliveryDigests, setDeliveryDigests] = useState<Record<string, string>>({});

  const recoveryKey = session.account && escrowGenesisHash
    ? `pact:escrow:${escrowGenesisHash}:${session.account}` : null;
  const [localSubmissions, setLocalSubmissions] = useState<{ key: string; rows: SubmittedEscrow[] }>();
  const recovery = recoveryKey
    ? localSubmissions?.key === recoveryKey ? localSubmissions.rows : readSubmittedEscrow(localStorage, recoveryKey)
    : [];
  const providerStorageKey = session.account ? `pact:provider:${session.account}` : null;
  useEffect(() => {
    try {
      setProviderLookup(providerStorageKey ? localStorage.getItem(providerStorageKey) ?? "" : "");
    } catch {
      setProviderLookup("");
    }
    setProviderLoaded(false);
    setProviderJobs([]);
  }, [providerStorageKey]);

  function updateRecovery(row: SubmittedEscrow, remove = false) {
    if (!recoveryKey) return;
    const saved = recovery;
    const next = saved.filter((entry) => entry.jobId !== row.jobId || entry.stage !== row.stage ||
      (remove && entry.transactionHash !== row.transactionHash));
    if (!remove) next.push(row);
    setLocalSubmissions({ key: recoveryKey, rows: next });
    try {
      localStorage.setItem(recoveryKey, JSON.stringify(next));
    } catch {
      if (!remove) setNotice(`Save this transaction hash before leaving: ${row.transactionHash}`);
    }
  }

  async function recoverSubmission(row: SubmittedEscrow) {
    setWorking(true);
    setError("");
    try {
      const result = await request<{ status: string }>(
        `/jobs/${encodeURIComponent(row.jobId)}/${row.stage}/confirm`,
        { method: "POST", body: JSON.stringify({ transactionHash: row.transactionHash, mode: row.mode }) },
      );
      updateRecovery(row, true);
      await refresh();
      await reloadProviderJobs();
      setNotice(result.status === "verified" ? "Transaction verified." : "Pact saved the transaction and is waiting for finality.");
    } catch (cause) {
      if (cause instanceof Error && "code" in cause &&
        cause.code === `${row.stage.toUpperCase()}_TRANSACTION_REJECTED`) {
        updateRecovery(row, true);
        await refresh();
        await reloadProviderJobs();
      }
      setError(cause instanceof Error ? cause.message : "Verification failed. Keep the original transaction hash.");
    } finally {
      setWorking(false);
    }
  }

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    setEscrowConfigured(null);
    try {
      const config = await request<{ configured: boolean; genesisHash: string | null }>("/jobs/escrow/config");
      setEscrowConfigured(config.configured);
      setEscrowGenesisHash(config.genesisHash?.toLowerCase() ?? "");
      const current = await request<Session>("/jobs/auth/session");
      setSession(current);
      if (current.authenticated) {
        const result = await request<{ jobs: Job[] }>("/jobs");
        setJobs(result.jobs);
      } else {
        setJobs([]);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load job records.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function connectWallet() {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const wallet = window.concordium;
      if (!wallet) throw new Error("Concordium Wallet for Web was not detected. Install or unlock the browser extension, then reload Pact.");
      const account = await wallet.connect();
      const challenge = await request<{ challengeId: string; message: string }>("/jobs/auth/challenge", {
        method: "POST",
        body: JSON.stringify({ account }),
      });
      const signature = await wallet.signMessage(account, challenge.message);
      await request("/jobs/auth/verify", {
        method: "POST",
        body: JSON.stringify({ challengeId: challenge.challengeId, signature }),
      });
      setNotice("Concordium account connected. Your job records are now available.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Wallet connection failed.");
    } finally {
      setWorking(false);
    }
  }

  async function loadProviderJobs(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!providerLookup.trim()) return;
    setProviderLoading(true);
    setProviderLoaded(false);
    setError("");
    try {
      const result = await request<{ jobs: Job[] }>(`/jobs/provider/${encodeURIComponent(providerLookup.trim())}`);
      setProviderJobs(result.jobs);
      setProviderLoaded(true);
      if (providerStorageKey) {
        try {
          localStorage.setItem(providerStorageKey, providerLookup.trim());
        } catch {
          // The inbox is still usable when local storage is disabled.
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Provider jobs could not be loaded.");
      setProviderJobs([]);
    } finally {
      setProviderLoading(false);
    }
  }

  async function reloadProviderJobs() {
    if (!providerLookup.trim()) return;
    try {
      const result = await request<{ jobs: Job[] }>(`/jobs/provider/${encodeURIComponent(providerLookup.trim())}`);
      setProviderJobs(result.jobs);
    } catch {
      setProviderJobs([]);
    }
  }

  async function authorizeProviderJob(job: Job) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const wallet = window.concordium;
      if (!wallet) throw new Error("Concordium Wallet for Web was not detected.");
      if (!session.account || session.account !== job.agreement.providerOwnerAccount)
        throw new Error("Connect the current CIS-8004 provider owner account before signing this job.");
      const challenge = await request<{ challengeId: string; message: string }>(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/owner-authorization/challenge`,
        { method: "POST" },
      );
      const signature = await wallet.signMessage(session.account, challenge.message);
      await request(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/owner-authorization/verify`,
        { method: "POST", body: JSON.stringify({ challengeId: challenge.challengeId, signature }) },
      );
      setNotice(`Provider owner authorization verified for ${job.agreement.jobId}. No payment was made.`);
      await reloadProviderJobs();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Provider authorization failed.");
    } finally {
      setWorking(false);
    }
  }

  async function confirmFunding(job: Job, transactionHash: string) {
    const result = await request<{ status: "pending" | "verified"; job?: Job }>(
      `/jobs/${encodeURIComponent(job.agreement.jobId)}/funding/confirm`,
      {
        method: "POST",
        body: JSON.stringify({ transactionHash }),
      },
    );
    await refresh();
    if (result.status === "verified") {
      setNotice(`Funding verified on Concordium. Transaction ${transactionHash.slice(0, 12)}…`);
    } else {
      setNotice("The funding transaction has been submitted. Pact is waiting for Concordium finality. Verify it again shortly.");
    }
  }

  async function fundJob(job: Job) {
    if (recovery.some((row) => row.jobId === job.agreement.jobId && row.stage === "funding")) {
      setError("Verify the saved transaction before submitting another.");
      return;
    }
    if (!fundingAcknowledgments[job.agreement.termsHash]) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      if (!escrowConfigured) throw new Error("The Concordium escrow contract is not configured on this deployment yet.");
      if (!session.account || session.account !== job.agreement.buyerAccount)
        throw new Error("Connect the buyer account that created this agreement before funding.");
      const prepared = await request<PreparedEscrowCall>(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/funding/prepare`,
        { method: "POST" },
      );
      const transactionHash = await sendEscrowUpdate(session.account, prepared, escrowGenesisHash);
      const submitted: SubmittedEscrow = { jobId: job.agreement.jobId, stage: "funding", transactionHash };
      updateRecovery(submitted);
      await confirmFunding(job, transactionHash);
      updateRecovery(submitted, true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The escrow funding transaction could not be submitted.");
    } finally {
      setWorking(false);
    }
  }

  async function verifyFunding(job: Job) {
    if (!job.fundingSubmission?.transactionHash) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await confirmFunding(job, job.fundingSubmission.transactionHash);
    } catch (cause) {
      await refresh();
      setError(cause instanceof Error ? cause.message : "Funding verification failed.");
    } finally {
      setWorking(false);
    }
  }

  async function signDeliveryReceipt(job: Job) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      if (!session.account || session.account !== job.agreement.providerOwnerAccount)
        throw new Error("Connect the verified CIS-8004 provider owner account before signing delivery evidence.");
      const wallet = window.concordium;
      if (!wallet) throw new Error("Concordium Wallet for Web was not detected.");
      const outputUri = deliveryUris[job.agreement.jobId]?.trim();
      const outputDigest = deliveryDigests[job.agreement.jobId]?.trim();
      if (!outputUri || !outputDigest) throw new Error("Enter the HTTPS deliverable URL and its SHA-256 digest.");
      const challenge = await request<{ challengeId: string; message: string }>(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/delivery/receipt/challenge`,
        { method: "POST", body: JSON.stringify({ outputUri, outputDigest }) },
      );
      const signature = await wallet.signMessage(session.account, challenge.message);
      await request(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/delivery/receipt/verify`,
        { method: "POST", body: JSON.stringify({ challengeId: challenge.challengeId, signature }) },
      );
      setNotice("Provider-signed delivery receipt verified. Submit the delivery transaction to commit its digest on-chain.");
      await refresh();
      await reloadProviderJobs();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The delivery receipt could not be signed.");
    } finally {
      setWorking(false);
    }
  }

  async function confirmDelivery(job: Job, transactionHash: string) {
    const result = await request<{ status: "pending" | "verified" }>(
      `/jobs/${encodeURIComponent(job.agreement.jobId)}/delivery/confirm`,
      { method: "POST", body: JSON.stringify({ transactionHash }) },
    );
    await refresh();
    await reloadProviderJobs();
    setNotice(result.status === "verified"
      ? `Delivery verified on Concordium. Transaction ${transactionHash.slice(0, 12)}…`
      : "The delivery transaction was submitted. Pact is waiting for Concordium finality.");
  }

  async function submitDelivery(job: Job) {
    if (recovery.some((row) => row.jobId === job.agreement.jobId && row.stage === "delivery")) {
      setError("Verify the saved transaction before submitting another.");
      return;
    }
    setWorking(true);
    setError("");
    setNotice("");
    try {
      if (!session.account) throw new Error("Connect the provider owner or registered payout wallet first.");
      const prepared = await request<PreparedEscrowCall>(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/delivery/prepare`,
        { method: "POST" },
      );
      const transactionHash = await sendEscrowUpdate(session.account, prepared, escrowGenesisHash);
      const submitted: SubmittedEscrow = { jobId: job.agreement.jobId, stage: "delivery", transactionHash };
      updateRecovery(submitted);
      await confirmDelivery(job, transactionHash);
      updateRecovery(submitted, true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The delivery transaction could not be submitted.");
    } finally {
      setWorking(false);
    }
  }

  async function verifyDelivery(job: Job) {
    if (!job.deliverySubmission?.transactionHash) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await confirmDelivery(job, job.deliverySubmission.transactionHash);
    } catch (cause) {
      await refresh();
      await reloadProviderJobs();
      setError(cause instanceof Error ? cause.message : "Delivery verification failed.");
    } finally {
      setWorking(false);
    }
  }

  async function confirmSettlement(job: Job, transactionHash: string, mode: "accept" | "auto_release") {
    const result = await request<{ status: "pending" | "verified" }>(
      `/jobs/${encodeURIComponent(job.agreement.jobId)}/settlement/confirm`,
      { method: "POST", body: JSON.stringify({ transactionHash, mode }) },
    );
    await refresh();
    await reloadProviderJobs();
    setNotice(result.status === "verified"
      ? `Escrow settlement verified on Concordium. Transaction ${transactionHash.slice(0, 12)}…`
      : "The settlement transaction was submitted. Pact is waiting for Concordium finality.");
  }

  async function settleJob(job: Job) {
    if (recovery.some((row) => row.jobId === job.agreement.jobId && row.stage === "settlement")) {
      setError("Verify the saved transaction before submitting another.");
      return;
    }
    setWorking(true);
    setError("");
    setNotice("");
    try {
      if (!session.account) throw new Error("Connect a Concordium account before settling this job.");
      const prepared = await request<PreparedEscrowCall & { mode: "accept" | "auto_release" }>(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/settlement/prepare`,
        { method: "POST" },
      );
      const transactionHash = await sendEscrowUpdate(session.account, prepared, escrowGenesisHash);
      const submitted: SubmittedEscrow = { jobId: job.agreement.jobId, stage: "settlement", transactionHash, mode: prepared.mode };
      updateRecovery(submitted);
      await confirmSettlement(job, transactionHash, prepared.mode);
      updateRecovery(submitted, true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The settlement transaction could not be submitted.");
    } finally {
      setWorking(false);
    }
  }

  async function verifySettlement(job: Job) {
    if (!job.settlementSubmission?.transactionHash) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await confirmSettlement(job, job.settlementSubmission.transactionHash, job.settlementSubmission.mode);
    } catch (cause) {
      await refresh();
      await reloadProviderJobs();
      setError(cause instanceof Error ? cause.message : "Settlement verification failed.");
    } finally {
      setWorking(false);
    }
  }

  async function confirmRefund(job: Job, transactionHash: string) {
    const result = await request<{ status: "pending" | "verified" }>(
      `/jobs/${encodeURIComponent(job.agreement.jobId)}/refund/confirm`,
      { method: "POST", body: JSON.stringify({ transactionHash }) },
    );
    await refresh();
    await reloadProviderJobs();
    setNotice(result.status === "verified"
      ? `Undelivered-job refund verified on Concordium. Transaction ${transactionHash.slice(0, 12)}…`
      : "The refund transaction was submitted. Pact is waiting for Concordium finality.");
  }

  async function refundJob(job: Job) {
    if (recovery.some((row) => row.jobId === job.agreement.jobId && row.stage === "refund")) {
      setError("Verify the saved transaction before submitting another.");
      return;
    }
    setWorking(true);
    setError("");
    setNotice("");
    try {
      if (!session.account || session.account !== job.agreement.buyerAccount)
        throw new Error("Connect the buyer account that funded this job before requesting a refund.");
      const prepared = await request<PreparedEscrowCall>(
        `/jobs/${encodeURIComponent(job.agreement.jobId)}/refund/prepare`,
        { method: "POST" },
      );
      const transactionHash = await sendEscrowUpdate(session.account, prepared, escrowGenesisHash);
      const submitted: SubmittedEscrow = { jobId: job.agreement.jobId, stage: "refund", transactionHash };
      updateRecovery(submitted);
      await confirmRefund(job, transactionHash);
      updateRecovery(submitted, true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The refund transaction could not be submitted.");
    } finally {
      setWorking(false);
    }
  }

  async function verifyRefund(job: Job) {
    if (!job.refundSubmission?.transactionHash) return;
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await confirmRefund(job, job.refundSubmission.transactionHash);
    } catch (cause) {
      await refresh();
      setError(cause instanceof Error ? cause.message : "Refund verification failed.");
    } finally {
      setWorking(false);
    }
  }

  async function logout() {
    setWorking(true);
    try {
      await request("/jobs/auth/logout", { method: "POST" });
      setSession({ authenticated: false, account: null });
      setJobs([]);
      setFundingAcknowledgments({});
      setProviderJobs([]);
      setProviderLoaded(false);
      setProviderLookup("");
      setDeliveryUris({});
      setDeliveryDigests({});
      setView("buyer");
      setNotice("Wallet session ended.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not end the session.");
    } finally {
      setWorking(false);
    }
  }

  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const amountAtomic = ccdToAtomic(amountCcd);
      const draft = JSON.stringify([
        session.account, providerAgentId.trim(), serviceDescription, amountAtomic,
        fundingHours, deliveryDays, acceptanceHours,
      ]);
      if (pendingCreate.current?.draft !== draft) {
        const now = Date.now();
        const fundingWindow = Number(fundingHours) * 3_600_000;
        pendingCreate.current = {
          draft,
          key: crypto.randomUUID(),
          body: JSON.stringify({
            providerAgentId: providerAgentId.trim(),
            serviceDescription,
            amountAtomic,
            fundingDeadline: new Date(now + fundingWindow).toISOString(),
            deliveryDeadline: new Date(now + fundingWindow + Number(deliveryDays) * 86_400_000).toISOString(),
            acceptanceWindowSeconds: Number(acceptanceHours) * 3600,
          }),
        };
      }
      const submission = pendingCreate.current;
      const result = await request<{ job: Job }>("/jobs", {
        method: "POST",
        headers: { "Idempotency-Key": submission.key },
        body: submission.body,
      });
      pendingCreate.current = null;
      setJobs((current) => [result.job, ...current.filter((job) => job.agreement.jobId !== result.job.agreement.jobId)]);
      setShowCreate(false);
      setProviderAgentId("");
      setServiceDescription("");
      setNotice(`Job agreement ${result.job.agreement.jobId} created. It is not funded yet.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Job agreement could not be created.");
    } finally {
      setWorking(false);
    }
  }

  const activeBuyerJobs = jobs.filter((job) => !isHistoricalJob(job));
  const activeProviderJobs = providerJobs.filter((job) => !isHistoricalJob(job));
  const history = [
    ...jobs.filter(isHistoricalJob).map((job) => ({ job, role: "Buyer" })),
    ...providerJobs.filter(isHistoricalJob).map((job) => ({ job, role: "Provider" })),
  ].sort((left, right) => Date.parse(historyDate(right.job)) - Date.parse(historyDate(left.job)));

  return (
    <div className="workspace-page">
      <div className="workspace-page-heading">
        <div>
          <div className="workspace-eyebrow">JOB AGREEMENTS · CONCORDIUM TESTNET</div>
          <h1>Jobs</h1>
          <p>Manage active agreements, respond to jobs for your agent, and revisit past outcomes.</p>
        </div>
        <span className="workspace-readonly-pill" role="status">
          {escrowConfigured === null
            ? loading ? "CHECKING ESCROW STATUS" : "ESCROW STATUS UNAVAILABLE"
            : escrowConfigured ? "CONCORDIUM TESTNET CONFIGURED" : "ESCROW CONTRACT NOT CONFIGURED"}
        </span>
      </div>

      {session.authenticated && recovery.length > 0 && (
        <section className="workspace-panel">
          <h2>Recover a submitted transaction</h2>
          <p>Verify the original transaction to resume tracking it in Pact.</p>
          {recovery.map((row) => (
            <div key={`${row.jobId}/${row.stage}`}>
              <p>{row.stage} · {short(row.jobId)} · <code>{row.transactionHash}</code></p>
              <button type="button" className="workspace-primary-button" disabled={working}
                onClick={() => void recoverSubmission(row)}>Verify saved transaction</button>
            </div>
          ))}
        </section>
      )}
      <section className="workspace-panel">
        <div className="workspace-panel-heading">
          <span className="workspace-panel-icon"><Wallet size={19}/></span>
          <div>
            <h2>{session.authenticated ? "Concordium account connected" : "Connect your Concordium account"}</h2>
            <p>{session.account ? short(session.account) : "Use Concordium Wallet for Web to sign a short-lived login challenge. This signature does not authorize a job or payment."}</p>
          </div>
          {session.authenticated
            ? <button type="button" className="workspace-secondary-button" disabled={working || providerLoading} onClick={logout}>Disconnect</button>
            : <button type="button" className="workspace-primary-button" disabled={working} onClick={connectWallet}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <Wallet size={15}/>} Connect wallet</button>}
        </div>
      </section>

      {error && <div className="workspace-inline-error" role="alert"><CircleAlert size={16}/>{error}</div>}
      {notice && <div className="workspace-notice" role="status"><CheckCircle2 size={16}/><p>{notice}</p></div>}

      {session.authenticated && (
        <nav className="workspace-job-views" aria-label="Job views">
          <button type="button" aria-pressed={view === "buyer"} onClick={() => setView("buyer")}>Buyer jobs <span>{activeBuyerJobs.length}</span></button>
          <button type="button" aria-pressed={view === "provider"} onClick={() => setView("provider")}>Provider inbox</button>
          <button type="button" aria-pressed={view === "history"} onClick={() => setView("history")}>Job history <span>{history.length}</span></button>
        </nav>
      )}

      {view === "buyer" && <section className="workspace-section">
        <div className="workspace-section-heading">
          <div><h2>Buyer jobs</h2><p>Create agreements and track work you requested.</p></div>
          {session.authenticated && <button type="button" className="workspace-primary-button" onClick={() => setShowCreate((value) => !value)}><Plus size={15}/>{showCreate ? "Close form" : "Create job"}</button>}
        </div>

        {showCreate && session.authenticated && (
          <form className="workspace-panel workspace-job-form" onSubmit={createJob}>
            <div className="workspace-panel-heading"><span className="workspace-panel-icon"><Bot size={18}/></span><div><h2>New fixed-price job</h2><p>Connect with the buyer account. The provider owner uses a separate account to authorize the job.</p></div></div>
            <label htmlFor="job-provider">Provider CIS-8004 token address</label>
            <input id="job-provider" required minLength={20} maxLength={80} value={providerAgentId} onChange={(event) => setProviderAgentId(event.target.value)} placeholder="Paste the provider agent token address"/>
            <label htmlFor="job-scope">Work scope and acceptance criteria</label>
            <textarea id="job-scope" required minLength={10} maxLength={2000} rows={4} value={serviceDescription} onChange={(event) => setServiceDescription(event.target.value)} aria-describedby="job-scope-guidance" placeholder="Example: one Markdown report with a feature table and two official sources."/>
            <small id="job-scope-guidance" className="workspace-muted">Specify what the provider must deliver and what you’ll check before accepting. The provider signs these exact terms.</small>
            <div className="workspace-job-form-grid">
              <div><label htmlFor="job-amount">Price in CCD</label><input id="job-amount" required inputMode="decimal" value={amountCcd} onChange={(event) => setAmountCcd(event.target.value)} pattern="^[0-9]+(\\.[0-9]{1,6})?$"/></div>
              <div><label htmlFor="job-funding">Hours to fund</label><input id="job-funding" type="number" min="1" max="168" value={fundingHours} onChange={(event) => setFundingHours(event.target.value)}/></div>
              <div><label htmlFor="job-delivery">Days to deliver after funding deadline</label><input id="job-delivery" type="number" min="1" max="90" value={deliveryDays} onChange={(event) => setDeliveryDays(event.target.value)}/></div>
              <div><label htmlFor="job-acceptance">Hours to accept after delivery</label><input id="job-acceptance" type="number" min="1" max="168" value={acceptanceHours} onChange={(event) => setAcceptanceHours(event.target.value)}/></div>
            </div>
            <div className="workspace-notice"><ShieldCheck size={16}/><p>Creating the agreement saves the terms. The provider owner signs it before funding can begin.</p></div>
            <button className="workspace-primary-button" type="submit" disabled={working}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <Plus size={15}/>} Create agreement</button>
          </form>
        )}

        {loading ? <p className="workspace-muted"><LoaderCircle className="workspace-spin" size={15}/> Loading your jobs…</p>
          : !session.authenticated ? <div className="workspace-empty-state"><span><Wallet size={22}/></span><h2>Connect to view your jobs</h2><p>Private job records are scoped to the buyer account or the current owner of the provider agent.</p></div>
          : activeBuyerJobs.length === 0 ? <div className="workspace-empty-state"><span><Activity size={22}/></span><h2>No active buyer jobs</h2><p>Create an agreement or open Job history to revisit past jobs.</p></div>
          : <div className="workspace-job-list">{activeBuyerJobs.map((job) => (
            <article className="workspace-panel workspace-job-card" key={job.agreement.jobId}>
              <div className="workspace-job-card-head"><div><span className="workspace-eyebrow">{job.status}</span><h3>{job.agreement.serviceDescription}</h3></div><span className="workspace-readonly-pill">{formatAmount(job.agreement.amountAtomic)}</span></div>
              <JobId id={job.agreement.jobId} />
              <div className="workspace-job-meta"><span>provider {short(job.agreement.providerAgentId)}</span>{job.status === "CREATED" && <span>fund by {new Date(job.agreement.fundingDeadline).toLocaleString()}</span>}<span>delivery by {new Date(job.agreement.deliveryDeadline).toLocaleString()}</span></div>
              <details className="workspace-job-hash"><summary>Agreement proof</summary><p>Job ID <code>{job.agreement.jobId}</code></p><code>{job.agreement.termsHash}</code></details>
              <div className={job.ownerAuthorization ? "workspace-payment-state is-enabled" : "workspace-payment-state is-disabled"}><i/>{job.ownerAuthorization ? "Provider owner authorization verified" : "Awaiting provider owner authorization"}</div>
              <p className="workspace-job-next"><strong>Next step</strong> {jobNextStep(job, escrowConfigured === true)}</p>
              <JobEvidence job={job} />
              {job.status === "CREATED" && job.ownerAuthorization && (
                <div className="workspace-job-actions">
                  {job.fundingSubmission
                    ? <button className="workspace-primary-button" type="button" disabled={working} onClick={() => verifyFunding(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <RefreshCw size={15}/>} Verify funding transaction</button>
                    : (
                      <div className="workspace-funding-review">
                        <p><strong>Review before funding.</strong> Pact records proof of delivery. You review the work for quality. After an on-chain delivery, anyone can trigger payout once the acceptance window expires. Pact v1 has no dispute process.</p>
                        <label>
                          <input type="checkbox" checked={Boolean(fundingAcknowledgments[job.agreement.termsHash])} onChange={(event) => {
                            const checked = event.target.checked;
                            setFundingAcknowledgments((current) => ({ ...current, [job.agreement.termsHash]: checked }));
                          }}/>
                          I understand the timeout payout and dispute rules.
                        </label>
                        <button className="workspace-primary-button" type="button" disabled={working || !escrowConfigured || !fundingAcknowledgments[job.agreement.termsHash]} onClick={() => fundJob(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <Wallet size={15}/>} Fund escrow</button>
                      </div>
                    )}
                </div>
              )}
              {job.status === "FUNDED" && job.fundingEvidence && (
                <div className="workspace-payment-state is-enabled"><i/> Funding finalized on Concordium · {short(job.fundingEvidence.transactionHash)}</div>
              )}
              {job.status === "DELIVERED" && job.deliveryEvidence && (
                <div className="workspace-payment-state is-enabled"><i/> Delivery finalized on Concordium · {short(job.deliveryEvidence.transactionHash)}</div>
              )}
              {job.deliveryReceipt && <a className="workspace-deliverable-link" href={job.deliveryReceipt.outputUri} target="_blank" rel="noreferrer">Open provider-signed deliverable</a>}
              {job.status === "RELEASED" && job.settlementEvidence && (
                <div className="workspace-payment-state is-enabled"><i/> Provider payout finalized · {short(job.settlementEvidence.transactionHash)}</div>
              )}
              {job.status === "REFUNDED" && job.refundEvidence && (
                <div className="workspace-payment-state is-enabled"><i/> Buyer refund finalized · {short(job.refundEvidence.transactionHash)}</div>
              )}
              {job.status === "DELIVERED" && job.acceptanceDeadline && session.account && (
                <div className="workspace-job-actions">
                  {job.settlementSubmission && (job.settlementSubmission.mode === "auto_release" || session.account === job.agreement.buyerAccount)
                    ? <button className="workspace-primary-button" type="button" disabled={working} onClick={() => verifySettlement(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <RefreshCw size={15}/>} Verify settlement</button>
                    : !job.settlementSubmission && (session.account === job.agreement.buyerAccount || (session.account === job.agreement.providerOwnerAccount && Date.now() > Date.parse(job.acceptanceDeadline)))
                      ? <button className="workspace-primary-button" type="button" disabled={working || !escrowConfigured} onClick={() => settleJob(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <Wallet size={15}/>} {Date.now() > Date.parse(job.acceptanceDeadline) ? "Trigger timeout release" : "Accept and release payment"}</button>
                      : null}
                </div>
              )}
              {job.status === "FUNDED" && session.account === job.agreement.buyerAccount && Date.now() > Date.parse(job.agreement.deliveryDeadline) && !job.deliverySubmission && (
                <div className="workspace-job-actions">
                  {job.refundSubmission
                    ? <button className="workspace-primary-button" type="button" disabled={working} onClick={() => verifyRefund(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <RefreshCw size={15}/>} Verify refund</button>
                    : <button className="workspace-primary-button" type="button" disabled={working || !escrowConfigured} onClick={() => refundJob(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <Wallet size={15}/>} Refund undelivered job</button>}
                </div>
              )}
              {job.status === "FUNDED" && job.deliverySubmission && <small className="workspace-muted">A provider delivery transaction is pending finality. Reconcile it before attempting a refund.</small>}
              {!escrowConfigured && job.status === "CREATED" && <small className="workspace-muted">The escrow contract address and module schema must be configured before this job can be funded.</small>}
              <div className="workspace-job-events">{job.events.length ? job.events.map((item, index) => <span key={index}>{item.type} · {new Date(item.at).toLocaleString()}</span>) : <span>Agreement created</span>}</div>
            </article>
          ))}</div>}
      </section>}

      {session.authenticated && view === "provider" && (
        <section className="workspace-section">
          <div className="workspace-section-heading">
            <div><h2>Provider inbox</h2><p>Connect as the current CIS-8004 owner to review jobs addressed to your agent and sign the exact agreement.</p></div>
          </div>
          <form className="workspace-panel workspace-provider-lookup" onSubmit={loadProviderJobs}>
            <label htmlFor="provider-inbox-agent">Your provider CIS-8004 token address</label>
            <div className="workspace-input-row">
              <input id="provider-inbox-agent" required disabled={providerLoading || working} value={providerLookup} onChange={(event) => {
                setProviderLookup(event.target.value);
                setProviderJobs([]);
                setProviderLoaded(false);
              }} placeholder="Paste your agent token address"/>
              <button type="submit" disabled={providerLoading}>{providerLoading ? <LoaderCircle className="workspace-spin" size={15}/> : <RefreshCw size={15}/>} Load jobs</button>
            </div>
          </form>
          {providerLoaded && !providerLoading && activeProviderJobs.length === 0 && (
            <p className="workspace-muted">No active jobs for this agent. Past jobs appear in Job history.</p>
          )}
          {activeProviderJobs.length > 0 && <div className="workspace-job-list">{activeProviderJobs.map((job) => (
            <article className="workspace-panel workspace-job-card" key={job.agreement.jobId}>
              <div className="workspace-job-card-head"><div><span className="workspace-eyebrow">{job.status}</span><h3>{job.agreement.serviceDescription}</h3></div><span className="workspace-readonly-pill">{formatAmount(job.agreement.amountAtomic)}</span></div>
              <JobId id={job.agreement.jobId} />
              <div className="workspace-job-meta"><span>buyer {short(job.agreement.buyerAccount)}</span><span>terms {short(job.agreement.termsHash)}</span></div>
              <p className="workspace-job-next"><strong>Next step</strong> {jobNextStep(job, escrowConfigured === true)}</p>
              <JobEvidence job={job} />
              {job.ownerAuthorization
                ? <div className="workspace-payment-state is-enabled"><i/> Owner authorization verified</div>
                : <button className="workspace-primary-button" type="button" disabled={working || session.account !== job.agreement.providerOwnerAccount} onClick={() => authorizeProviderJob(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <ShieldCheck size={15}/>} Sign job authorization</button>}
              {job.status === "FUNDED" && !job.deliveryReceipt && session.account === job.agreement.providerOwnerAccount && (
                <div className="workspace-job-form workspace-delivery-form">
                  <label htmlFor={`delivery-uri-${job.agreement.jobId}`}>Deliverable HTTPS URL</label>
                  <input
                    id={`delivery-uri-${job.agreement.jobId}`}
                    type="url"
                    required
                    value={deliveryUris[job.agreement.jobId] ?? ""}
                    onChange={(event) => setDeliveryUris((current) => ({ ...current, [job.agreement.jobId]: event.target.value }))}
                    placeholder="https://…"
                  />
                  <label htmlFor={`delivery-digest-${job.agreement.jobId}`}>Deliverable SHA-256 digest</label>
                  <input
                    id={`delivery-digest-${job.agreement.jobId}`}
                    required
                    value={deliveryDigests[job.agreement.jobId] ?? ""}
                    onChange={(event) => setDeliveryDigests((current) => ({ ...current, [job.agreement.jobId]: event.target.value }))}
                    placeholder="64 hexadecimal characters"
                    pattern="^(0x)?[0-9a-fA-F]{64}$"
                  />
                  <label htmlFor={`delivery-file-${job.agreement.jobId}`}>Or calculate the digest from the final file</label>
                  <input id={`delivery-file-${job.agreement.jobId}`} type="file" disabled={working}
                    onChange={async (event) => {
                      const file = event.currentTarget.files?.[0];
                      if (!file) return;
                      setWorking(true);
                      setError("");
                      try {
                        const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
                        const digest = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
                        setDeliveryDigests((current) => ({ ...current, [job.agreement.jobId]: digest }));
                      } catch {
                        setError("Could not hash this file. You can still enter its digest manually.");
                      } finally {
                        setWorking(false);
                      }
                    }} />
                  <small className="workspace-muted">Use a URL you can share publicly. The signed URL appears in the public evidence bundle after delivery finalizes. Enter the SHA-256 digest of the final file.</small>
                  <button className="workspace-primary-button" type="button" disabled={working} onClick={() => signDeliveryReceipt(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <ShieldCheck size={15}/>} Sign delivery receipt</button>
                </div>
              )}
              {job.deliveryReceipt && (
                <>
                  <div className="workspace-payment-state is-enabled"><i/> Provider-signed receipt verified · SHA-256 {short(job.deliveryReceipt.outputDigest)}</div>
                  <a className="workspace-deliverable-link" href={job.deliveryReceipt.outputUri} target="_blank" rel="noreferrer">Open signed deliverable</a>
                </>
              )}
              {job.status === "FUNDED" && job.deliveryReceipt && (
                <div className="workspace-job-actions">
                  {job.deliverySubmission
                    ? <button className="workspace-primary-button" type="button" disabled={working} onClick={() => verifyDelivery(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <RefreshCw size={15}/>} Verify delivery transaction</button>
                    : <button className="workspace-primary-button" type="button" disabled={working || !escrowConfigured} onClick={() => submitDelivery(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <Wallet size={15}/>} Submit delivery on-chain</button>}
                </div>
              )}
              {job.status === "DELIVERED" && job.deliveryEvidence && (
                <div className="workspace-payment-state is-enabled"><i/> Delivery finalized · {short(job.deliveryEvidence.transactionHash)}</div>
              )}
              {job.status === "RELEASED" && job.settlementEvidence && (
                <div className="workspace-payment-state is-enabled"><i/> Provider payout finalized · {short(job.settlementEvidence.transactionHash)}</div>
              )}
              {job.status === "REFUNDED" && job.refundEvidence && (
                <div className="workspace-payment-state is-enabled"><i/> Buyer refund finalized · {short(job.refundEvidence.transactionHash)}</div>
              )}
              {job.status === "DELIVERED" && job.acceptanceDeadline && Date.now() > Date.parse(job.acceptanceDeadline) && (
                <div className="workspace-job-actions">
                  {job.settlementSubmission?.mode === "auto_release"
                    ? <button className="workspace-primary-button" type="button" disabled={working} onClick={() => verifySettlement(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <RefreshCw size={15}/>} Verify timeout release</button>
                    : !job.settlementSubmission
                      ? <button className="workspace-primary-button" type="button" disabled={working || !escrowConfigured} onClick={() => settleJob(job)}>{working ? <LoaderCircle className="workspace-spin" size={15}/> : <Wallet size={15}/>} Trigger timeout release</button>
                      : null}
                </div>
              )}
            </article>
          ))}</div>}
        </section>
      )}
      {session.authenticated && view === "history" && (
        <section className="workspace-section" aria-labelledby="job-history-heading">
          <div className="workspace-section-heading">
            <div><h2 id="job-history-heading">Job history</h2><p>Review payouts, refunds, and agreements that expired before funding.</p></div>
          </div>
          {!providerLoaded && <p className="workspace-muted">To include an agent’s past jobs, load the agent in <button type="button" className="workspace-inline-action workspace-history-inbox" onClick={() => setView("provider")}>Provider inbox</button>.</p>}
          {loading ? <p className="workspace-muted" role="status">Loading job history…</p> : history.length === 0 ? (
            <div className="workspace-empty-state"><h3>No past jobs yet</h3><p>Jobs appear here when they settle, are refunded, or pass the funding deadline without a funding submission.</p></div>
          ) : (
            <div className="workspace-job-list">{history.map(({ job, role }) => (
              <article className="workspace-panel workspace-job-card" key={`${role}-${job.agreement.jobId}`}>
                <div className="workspace-job-card-head">
                  <div><span className="workspace-eyebrow">{role} · {job.status === "RELEASED" ? "Paid" : job.status === "REFUNDED" ? "Refunded" : "Funding expired"}</span><h3>{job.agreement.serviceDescription}</h3></div>
                  <span className="workspace-readonly-pill">{formatAmount(job.agreement.amountAtomic)}</span>
                </div>
                <JobId id={job.agreement.jobId} />
              <div className="workspace-job-meta"><time dateTime={historyDate(job)}>{new Date(historyDate(job)).toLocaleString()}</time></div>
                <JobEvidence job={job} />
              </article>
            ))}</div>
          )}
        </section>
      )}
    </div>
  );
}
