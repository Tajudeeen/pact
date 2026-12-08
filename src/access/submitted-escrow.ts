export type EscrowStage = "funding" | "delivery" | "settlement" | "refund";
export type SubmittedEscrow = {
  jobId: string;
  stage: EscrowStage;
  transactionHash: string;
  mode?: "accept" | "auto_release";
};

export function readSubmittedEscrow(storage: Storage, key: string): SubmittedEscrow[] {
  try {
    const rows: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    if (!Array.isArray(rows)) return [];
    return rows.filter((row): row is SubmittedEscrow =>
      row && typeof row.jobId === "string" &&
      typeof row.transactionHash === "string" && /^[0-9a-f]{64}$/i.test(row.transactionHash) &&
      ["funding", "delivery", "settlement", "refund"].includes(row.stage) &&
      (row.stage !== "settlement" || row.mode === "accept" || row.mode === "auto_release"),
    );
  } catch {
    return [];
  }
}
