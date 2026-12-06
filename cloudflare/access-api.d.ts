export function isAllowedBrowserRequest(
  request: Request,
  expectedOrigin: string,
  additionalOrigins?: string,
): boolean;

export interface ConcordiumCredentialInfo {
  threshold: number;
  keys: Map<number, Uint8Array>;
}

export interface ConcordiumAccountInfo {
  accountAddress: Uint8Array;
  accountThreshold: number;
  credentials: Map<number, ConcordiumCredentialInfo>;
}

export declare function fetchConcordiumAccountInfo(account: string): Promise<ConcordiumAccountInfo>;

export declare function decodeAccountAddress(value: string): Promise<Uint8Array>;

export declare function verifyConcordiumMessageSignature(
  message: string,
  account: string | null,
  signature: unknown,
  accountInfo: ConcordiumAccountInfo,
): Promise<boolean>;
