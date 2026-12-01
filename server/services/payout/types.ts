/**
 * Chain-agnostic payout interface. Algorand x402 is the first implementation;
 * an EVM (Base / Ethereum) x402 provider can be added beside it later.
 */
export interface PayoutRequest {
  contributionId: string;
  payTo: string;
  /** Atomic units of the payout asset. */
  amountBaseUnits: string;
}

export interface PayoutReceipt {
  txId: string;
  network: string;
  payer: string;
  amountBaseUnits: string;
}

export interface PayoutProvider {
  readonly network: string;
  pay(req: PayoutRequest): Promise<PayoutReceipt>;
}
