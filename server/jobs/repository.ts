import type { RecordStore } from "../records";
import {
  createJobAgreement,
  transitionJob,
  type JobAgreement,
  type JobCommand,
  type JobRecord,
  type JobStatus,
} from "./domain";

export class JobRepositoryConflict extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JobRepositoryConflict";
  }
}

/**
 * SQLite persistence for the job domain. Every state transition is performed
 * inside BEGIN IMMEDIATE and guarded by the expected current status.
 *
 * Every chain-backed transition requires finalized transaction evidence from
 * the server-side Concordium verifier. This repository validates the evidence
 * shape and expected entrypoint; it is not itself a chain or signature verifier.
 */
export class SqlJobRepository {
  constructor(private readonly store: RecordStore) {
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS pact_job_owner_challenges (
        id TEXT PRIMARY KEY,
        job_id TEXT NOT NULL,
        account TEXT NOT NULL,
        message TEXT NOT NULL,
        expires INTEGER NOT NULL,
        consumed INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS pact_job_owner_challenges_expiry
        ON pact_job_owner_challenges(expires);
      CREATE TABLE IF NOT EXISTS pact_jobs (
        job_id TEXT PRIMARY KEY,
        buyer_account TEXT NOT NULL,
        provider_agent_id TEXT NOT NULL,
        status TEXT NOT NULL,
        terms_hash TEXT NOT NULL,
        state_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS pact_jobs_buyer_status
        ON pact_jobs(buyer_account, status, created_at);
      CREATE INDEX IF NOT EXISTS pact_jobs_provider_status
        ON pact_jobs(provider_agent_id, status, created_at);
    `);
    // Older builds stored ACCEPTED and REFUNDABLE as database states before
    // the contract's atomic accept/release and direct undelivered refund flow.
    store.atomic(() => {
      const legacyRows = store.db.prepare(
        "SELECT job_id, status, state_json FROM pact_jobs WHERE status IN ('ACCEPTED', 'REFUNDABLE')",
      ).all() as Array<{ job_id: string; status: string; state_json: string }>;
      for (const row of legacyRows) {
        const next = JSON.parse(row.state_json) as Record<string, unknown>;
        const nextStatus = row.status === "ACCEPTED" ? "DELIVERED" : "FUNDED";
        next.status = nextStatus;
        delete next.acceptedAt;
        delete next.refundableAt;
        store.db.prepare(
          "UPDATE pact_jobs SET status=?, state_json=? WHERE job_id=? AND status=?",
        ).run(nextStatus, JSON.stringify(next), row.job_id, row.status);
      }
    });
  }

  create(agreement: JobAgreement): JobRecord {
    const { termsHash, ...terms } = agreement;
    const validatedAgreement = createJobAgreement(terms);
    if (validatedAgreement.termsHash !== termsHash) {
      throw new JobRepositoryConflict("Job agreement terms hash does not match its canonical terms.");
    }
    const record: JobRecord = {
      agreement: validatedAgreement,
      status: "CREATED",
      createdAt: agreement.createdAt,
      events: [],
    };
    this.store.atomic(() => {
      this.store.db.prepare(
        `INSERT INTO pact_jobs
          (job_id, buyer_account, provider_agent_id, status, terms_hash, state_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        agreement.jobId,
        agreement.buyerAccount,
        agreement.providerAgentId,
        record.status,
        agreement.termsHash,
        JSON.stringify(record),
        agreement.createdAt,
        agreement.createdAt,
      );
    });
    return record;
  }

  get(jobId: string): JobRecord | null {
    const row = this.store.db.prepare(
      "SELECT state_json FROM pact_jobs WHERE job_id = ?",
    ).get(jobId) as { state_json: string } | undefined;
    return row ? JSON.parse(row.state_json) as JobRecord : null;
  }

  listForBuyer(account: string, limit = 50): JobRecord[] {
    return this.list("buyer_account", account, limit);
  }

  listForProvider(agentId: string, limit = 50): JobRecord[] {
    return this.list("provider_agent_id", agentId, limit);
  }

  listPendingSubmissions(limit = 50): JobRecord[] {
    const safeLimit = Number.isFinite(limit)
      ? Math.max(1, Math.min(200, Math.trunc(limit)))
      : 50;
    const rows = this.store.db.prepare(
      `SELECT state_json FROM pact_jobs
       WHERE status IN ('CREATED', 'FUNDED', 'DELIVERED')
         AND (
           json_extract(state_json, '$.fundingSubmission') IS NOT NULL OR
           json_extract(state_json, '$.deliverySubmission') IS NOT NULL OR
           json_extract(state_json, '$.settlementSubmission') IS NOT NULL OR
           json_extract(state_json, '$.refundSubmission') IS NOT NULL
         )
       ORDER BY updated_at ASC LIMIT ?`,
    ).all(safeLimit) as { state_json: string }[];
    return rows.map((row) => JSON.parse(row.state_json) as JobRecord);
  }

  private list(column: "buyer_account" | "provider_agent_id", value: string, limit: number): JobRecord[] {
    const safeLimit = Number.isFinite(limit)
      ? Math.max(1, Math.min(100, Math.trunc(limit)))
      : 50;
    const rows = this.store.db.prepare(
      `SELECT state_json FROM pact_jobs WHERE ${column} = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(value, safeLimit) as { state_json: string }[];
    return rows.map((row) => JSON.parse(row.state_json) as JobRecord);
  }

  createOwnerChallenge(input: { id: string; jobId: string; account: string; message: string; expires: number }) {
    this.store.db.prepare(
      "INSERT INTO pact_job_owner_challenges (id, job_id, account, message, expires) VALUES (?, ?, ?, ?, ?)",
    ).run(input.id, input.jobId, input.account, input.message, input.expires);
  }

  getOwnerChallenge(id: string) {
    return this.store.db.prepare(
      "SELECT id, job_id, account, message, expires, consumed FROM pact_job_owner_challenges WHERE id=?",
    ).get(id) as { id: string; job_id: string; account: string; message: string; expires: number; consumed: number } | undefined;
  }

  consumeOwnerChallenge(id: string, now: number): boolean {
    const result = this.store.db.prepare(
      "UPDATE pact_job_owner_challenges SET consumed=1 WHERE id=? AND expires>? AND consumed=0",
    ).run(id, now);
    return Number(result.changes) === 1;
  }

  attachOwnerAuthorization(jobId: string, authorization: NonNullable<JobRecord["ownerAuthorization"]>): JobRecord {
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "CREATED") throw new JobRepositoryConflict("Owner authorization must be completed before funding.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (
        authorization.account !== current.agreement.providerOwnerAccount ||
        authorization.agentId !== current.agreement.providerAgentId ||
        authorization.providerWallet !== current.agreement.providerWallet ||
        authorization.termsHash !== current.agreement.termsHash
      ) throw new JobRepositoryConflict("Owner authorization does not match the immutable job agreement.");
      const next = { ...current, ownerAuthorization: authorization };
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='CREATED' AND terms_hash=?",
      ).run(JSON.stringify(next), authorization.verifiedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1) throw new JobRepositoryConflict("Owner authorization lost its compare-and-set race.");
      return next;
    });
  }

  attachFundingSubmission(jobId: string, transactionHash: string, submittedAt: string): JobRecord {
    if (!/^[0-9a-f]{64}$/i.test(transactionHash))
      throw new JobRepositoryConflict("A valid Concordium transaction hash is required.");
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "CREATED") throw new JobRepositoryConflict("Only a created job can attach a funding submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (current.fundingSubmission && current.fundingSubmission.transactionHash !== transactionHash.toLowerCase())
        throw new JobRepositoryConflict("A different funding transaction is already attached to this job.");
      if (current.fundingSubmission) return current;
      const next = {
        ...current,
        fundingSubmission: {
          transactionHash: transactionHash.toLowerCase(),
          submittedAt,
        },
      };
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='CREATED' AND terms_hash=?",
      ).run(JSON.stringify(next), submittedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Funding submission attachment lost its compare-and-set race.");
      return next;
    });
  }

  clearFundingSubmission(jobId: string, transactionHash: string, clearedAt: string): JobRecord {
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "CREATED") throw new JobRepositoryConflict("Only a created job can clear a funding submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (current.fundingSubmission?.transactionHash !== transactionHash.toLowerCase())
        throw new JobRepositoryConflict("The funding submission does not match the job's pending transaction.");
      const next = { ...current };
      delete next.fundingSubmission;
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='CREATED' AND terms_hash=?",
      ).run(JSON.stringify(next), clearedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Funding submission cleanup lost its compare-and-set race.");
      return next;
    });
  }

  attachDeliveryReceipt(jobId: string, receipt: NonNullable<JobRecord["deliveryReceipt"]>): JobRecord {
    if (!/^0x[0-9a-f]{64}$/i.test(receipt.outputDigest))
      throw new JobRepositoryConflict("A valid SHA-256 delivery digest is required.");
    if (!receipt.message || !receipt.challengeId || !receipt.signature)
      throw new JobRepositoryConflict("A verified provider-signed delivery receipt is required.");
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "FUNDED") throw new JobRepositoryConflict("A delivery receipt can only be attached to a funded job.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (
        receipt.providerOwnerAccount !== current.agreement.providerOwnerAccount ||
        current.ownerAuthorization?.account !== receipt.providerOwnerAccount ||
        current.ownerAuthorization.termsHash !== current.agreement.termsHash
      ) throw new JobRepositoryConflict("The delivery receipt signer does not match the verified provider owner.");
      if (current.deliveryReceipt && current.deliveryReceipt.message !== receipt.message)
        throw new JobRepositoryConflict("A different delivery receipt is already attached to this job.");
      const next = { ...current, deliveryReceipt: current.deliveryReceipt ?? receipt };
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='FUNDED' AND terms_hash=?",
      ).run(JSON.stringify(next), receipt.signedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Delivery receipt attachment lost its compare-and-set race.");
      return next;
    });
  }

  attachDeliverySubmission(jobId: string, transactionHash: string, submittedAt: string): JobRecord {
    if (!/^[0-9a-f]{64}$/i.test(transactionHash))
      throw new JobRepositoryConflict("A valid Concordium transaction hash is required.");
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "FUNDED") throw new JobRepositoryConflict("Only funded jobs can attach a delivery submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (!current.deliveryReceipt) throw new JobRepositoryConflict("A verified provider-signed delivery receipt is required.");
      if (current.deliverySubmission && current.deliverySubmission.transactionHash !== transactionHash.toLowerCase())
        throw new JobRepositoryConflict("A different delivery transaction is already attached to this job.");
      const next = {
        ...current,
        deliverySubmission: current.deliverySubmission ?? {
          transactionHash: transactionHash.toLowerCase(),
          submittedAt,
        },
      };
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='FUNDED' AND terms_hash=?",
      ).run(JSON.stringify(next), submittedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Delivery submission attachment lost its compare-and-set race.");
      return next;
    });
  }

  clearDeliverySubmission(jobId: string, transactionHash: string, clearedAt: string): JobRecord {
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "FUNDED") throw new JobRepositoryConflict("Only funded jobs can clear a delivery submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (current.deliverySubmission?.transactionHash !== transactionHash.toLowerCase())
        throw new JobRepositoryConflict("The delivery submission does not match the job's pending transaction.");
      const next = { ...current };
      delete next.deliverySubmission;
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='FUNDED' AND terms_hash=?",
      ).run(JSON.stringify(next), clearedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Delivery submission cleanup lost its compare-and-set race.");
      return next;
    });
  }

  attachSettlementSubmission(jobId: string, transactionHash: string, submittedAt: string, mode: "accept" | "auto_release"): JobRecord {
    if (!/^[0-9a-f]{64}$/i.test(transactionHash))
      throw new JobRepositoryConflict("A valid Concordium transaction hash is required.");
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "DELIVERED") throw new JobRepositoryConflict("Only delivered jobs can attach a settlement submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (current.settlementSubmission && (
        current.settlementSubmission.transactionHash !== transactionHash.toLowerCase() ||
        current.settlementSubmission.mode !== mode
      )) throw new JobRepositoryConflict("A different settlement transaction is already attached to this job.");
      const next = {
        ...current,
        settlementSubmission: current.settlementSubmission ?? {
          transactionHash: transactionHash.toLowerCase(),
          submittedAt,
          mode,
        },
      };
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='DELIVERED' AND terms_hash=?",
      ).run(JSON.stringify(next), submittedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Settlement submission attachment lost its compare-and-set race.");
      return next;
    });
  }

  clearSettlementSubmission(jobId: string, transactionHash: string, clearedAt: string): JobRecord {
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "DELIVERED") throw new JobRepositoryConflict("Only delivered jobs can clear a settlement submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (current.settlementSubmission?.transactionHash !== transactionHash.toLowerCase())
        throw new JobRepositoryConflict("The settlement submission does not match the job's pending transaction.");
      const next = { ...current };
      delete next.settlementSubmission;
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='DELIVERED' AND terms_hash=?",
      ).run(JSON.stringify(next), clearedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Settlement submission cleanup lost its compare-and-set race.");
      return next;
    });
  }

  attachRefundSubmission(jobId: string, transactionHash: string, submittedAt: string): JobRecord {
    if (!/^[0-9a-f]{64}$/i.test(transactionHash))
      throw new JobRepositoryConflict("A valid Concordium transaction hash is required.");
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "FUNDED") throw new JobRepositoryConflict("Only funded jobs can attach a refund submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (current.deliverySubmission)
        throw new JobRepositoryConflict("A provider delivery transaction must be reconciled before a refund can be submitted.");
      if (current.refundSubmission && current.refundSubmission.transactionHash !== transactionHash.toLowerCase())
        throw new JobRepositoryConflict("A different refund transaction is already attached to this job.");
      const next = {
        ...current,
        refundSubmission: current.refundSubmission ?? {
          transactionHash: transactionHash.toLowerCase(),
          submittedAt,
        },
      };
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='FUNDED' AND terms_hash=?",
      ).run(JSON.stringify(next), submittedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Refund submission attachment lost its compare-and-set race.");
      return next;
    });
  }

  clearRefundSubmission(jobId: string, transactionHash: string, clearedAt: string): JobRecord {
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id=?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== "FUNDED") throw new JobRepositoryConflict("Only funded jobs can clear a refund submission.");
      const current = JSON.parse(row.state_json) as JobRecord;
      if (current.refundSubmission?.transactionHash !== transactionHash.toLowerCase())
        throw new JobRepositoryConflict("The refund submission does not match the job's pending transaction.");
      const next = { ...current };
      delete next.refundSubmission;
      const result = this.store.db.prepare(
        "UPDATE pact_jobs SET state_json=?, updated_at=? WHERE job_id=? AND status='FUNDED' AND terms_hash=?",
      ).run(JSON.stringify(next), clearedAt, jobId, current.agreement.termsHash);
      if (Number(result.changes) !== 1)
        throw new JobRepositoryConflict("Refund submission cleanup lost its compare-and-set race.");
      return next;
    });
  }

  transition(jobId: string, expected: JobStatus, command: JobCommand, evidence?: JobRecord["fundingEvidence"]): JobRecord {
    return this.store.atomic(() => {
      const row = this.store.db.prepare(
        "SELECT status, state_json FROM pact_jobs WHERE job_id = ?",
      ).get(jobId) as { status: JobStatus; state_json: string } | undefined;
      if (!row) throw new JobRepositoryConflict("Job does not exist.");
      if (row.status !== expected) {
        throw new JobRepositoryConflict("Job state changed. Reload the job before retrying.");
      }

      const current = JSON.parse(row.state_json) as JobRecord;
      if (
        !evidence ||
        !/^[0-9a-f]{64}$/i.test(evidence.transactionHash) ||
        !/^[0-9a-f]{64}$/i.test(evidence.blockHash) ||
        !/^[0-9a-f]+$/i.test(evidence.eventHex) ||
        !/^\d+$/.test(evidence.contract.index) ||
        !/^\d+$/.test(evidence.contract.subindex) ||
        !Number.isFinite(Date.parse(evidence.verifiedAt))
      ) throw new JobRepositoryConflict("A finalized, independently verified Concordium transaction is required.");
      if ("transactionRef" in command && command.transactionRef.toLowerCase() !== evidence.transactionHash.toLowerCase())
        throw new JobRepositoryConflict("The transaction reference does not match the verified chain evidence.");
      const expectedEntrypoint = command.type === "FUND"
        ? "pact_escrow.fund"
        : command.type === "DELIVER"
          ? "pact_escrow.deliver"
          : command.type === "RELEASE"
            ? "pact_escrow.accept"
            : command.type === "AUTO_RELEASE"
              ? "pact_escrow.auto_release"
              : command.type === "REFUND"
                ? "pact_escrow.refund_undelivered"
                : "";
      if (!expectedEntrypoint || evidence.receiveName !== expectedEntrypoint)
        throw new JobRepositoryConflict("Chain evidence does not match the requested job transition.");
      const next = transitionJob(current, command);
      const verifiedEvidence = { ...evidence };
      if (command.type === "FUND") next.fundingEvidence = verifiedEvidence;
      else if (command.type === "DELIVER") next.deliveryEvidence = verifiedEvidence;
      else if (command.type === "RELEASE" || command.type === "AUTO_RELEASE") next.settlementEvidence = verifiedEvidence;
      else if (command.type === "REFUND") next.refundEvidence = verifiedEvidence;
      const result = this.store.db.prepare(
        `UPDATE pact_jobs
         SET status = ?, state_json = ?, updated_at = ?
         WHERE job_id = ? AND status = ? AND terms_hash = ?`,
      ).run(
        next.status,
        JSON.stringify(next),
        command.at,
        jobId,
        expected,
        current.agreement.termsHash,
      );
      if (Number(result.changes) !== 1) {
        throw new JobRepositoryConflict("Job transition lost its compare-and-set race.");
      }
      return next;
    });
  }
}
