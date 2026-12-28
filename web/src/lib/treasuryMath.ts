export const BPS_DENOMINATOR = 10_000n;
export const PRICE_SCALE = 100_000_000n; // $100.000000
export const REPO_FACTOR_SCALE = 10_000_000_000n; // 1e10
export const REPO_INTEREST_DENOM = 3_600_000n; // 10_000 * 360
export const USD_SCALE = 1_000_000n;
export const NUM_TICKS = 16;

export interface TickMetrics {
  rateBps: number;
  discountPer100: bigint;
  pricePer100: bigint;
  investmentRateMilliPct: bigint;
}

/**
 * Exact 31 CFR Part 356 Appendix B bank-discount and Actual/365 investment yield math
 * matching CedulaDesk.sol to the 6th decimal place.
 */
export function computeTickMetrics(rateBps: number, termDays: number): TickMetrics {
  const safeDays = BigInt(Math.max(1, termDays));
  const discountPer100 =
    (PRICE_SCALE * BigInt(rateBps) * safeDays) / (BPS_DENOMINATOR * 360n);
  const pricePer100 = PRICE_SCALE - discountPer100;
  const invNum = discountPer100 * 365n * 100_000n;
  const invDen = pricePer100 * safeDays;
  const investmentRateMilliPct = invDen > 0n ? (invNum + invDen / 2n) / invDen : 0n;

  return {
    rateBps,
    discountPer100,
    pricePer100,
    investmentRateMilliPct,
  };
}

export function computeEstimatedCashCost(parAmount: bigint, pricePer100: bigint): bigint {
  return (parAmount * pricePer100) / PRICE_SCALE;
}

export interface RepoPreview {
  marketValue: bigint;
  purchasePrice: bigint;
  repoInterest: bigint;
  repurchasePrice: bigint;
}

/**
 * Exact ICMA GMRA Actual/360 repo valuation matching CedulaDesk.sol single-step haircut factor.
 */
export function computeRepoPreview(
  pledgedPar: bigint,
  pricePer100: bigint,
  haircutBps: number,
  repoRateBps: number,
  repoDays: number
): RepoPreview {
  const marketValue = (pledgedPar * pricePer100) / PRICE_SCALE;
  const purchaseFactor1e10 =
    (pricePer100 * (BPS_DENOMINATOR - BigInt(haircutBps))) / 100n;
  const purchasePrice = (pledgedPar * purchaseFactor1e10) / REPO_FACTOR_SCALE;
  const repoInterest =
    (purchasePrice * BigInt(repoRateBps) * BigInt(repoDays)) / REPO_INTEREST_DENOM;
  const repurchasePrice = purchasePrice + repoInterest;
  return { marketValue, purchasePrice, repoInterest, repurchasePrice };
}

export function parseUsdInput(raw: string): bigint | null {
  const cleaned = raw.replace(/[$,_\s]/g, "").trim();
  if (!cleaned) return null;
  if (!/^\d+(\.\d{0,6})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return BigInt(whole) * USD_SCALE + BigInt(frac.padEnd(6, "0"));
}

export function formatUsd(amount: bigint, decimals = 2): string {
  const neg = amount < 0n;
  const abs = neg ? -amount : amount;
  const whole = abs / USD_SCALE;
  const fracRaw = (abs % USD_SCALE).toString().padStart(6, "0");
  const frac = decimals === 6 ? fracRaw : fracRaw.slice(0, decimals);
  const wholeFmt = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}$${wholeFmt}${decimals > 0 ? `.${frac}` : ""}`;
}

export function formatPricePer100(pricePer100: bigint): string {
  const whole = pricePer100 / USD_SCALE;
  const frac = (pricePer100 % USD_SCALE).toString().padStart(6, "0");
  return `${whole}.${frac}`;
}

export function formatBpsPct(bps: number | bigint, decimals = 3): string {
  return `${(Number(bps) / 100).toFixed(decimals)}%`;
}

export function formatMilliPct(milliPct: number | bigint): string {
  return `${(Number(milliPct) / 1000).toFixed(3)}%`;
}

export function formatBidToCover(bps: number | bigint): string {
  return `${(Number(bps) / 10_000).toFixed(2)}x`;
}

export function formatHandle(handle: string | undefined): string {
  if (!handle || handle === "0x" || /^0x0+$/.test(handle)) {
    return "0x0000…0000 (empty)";
  }
  return `${handle.slice(0, 6)}…${handle.slice(-4)}`;
}

export function formatAddress(addr: string | undefined): string {
  if (!addr) return "—";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function formatUtcDate(unixSeconds: bigint | number): string {
  const n = Number(unixSeconds);
  if (!Number.isFinite(n) || n <= 0) return "—";
  const d = new Date(n * 1000);
  return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

export function isZeroHandle(handle: string | undefined): boolean {
  return !handle || /^0x0+$/.test(handle);
}

/**
 * Retries live Relayer/Coprocessor decryption calls with backoff because ciphertext
 * evaluation and KMS signature propagation occur asynchronously after block mining.
 */
export async function withRelayerBackoff<T>(
  label: string,
  fn: () => Promise<T>,
  onStatus?: (message: string) => void,
  opts: { initialDelayMs?: number; intervalMs?: number; maxWaitMs?: number } = {}
): Promise<T> {
  const initialDelayMs = opts.initialDelayMs ?? 5_000;
  const intervalMs = opts.intervalMs ?? 5_000;
  const maxWaitMs = opts.maxWaitMs ?? 90_000;
  const startedAt = Date.now();

  if (initialDelayMs > 0) {
    onStatus?.(`Waiting ${Math.round(initialDelayMs / 1000)}s for Coprocessor/KMS before ${label}...`);
    await new Promise((r) => setTimeout(r, initialDelayMs));
  }

  let attempt = 0;
  let lastErr: unknown;
  while (Date.now() - startedAt <= maxWaitMs) {
    attempt++;
    try {
      onStatus?.(`${label} — contacting Zama Testnet Relayer (attempt ${attempt})...`);
      return await fn();
    } catch (err) {
      lastErr = err;
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      if (Date.now() - startedAt + intervalMs > maxWaitMs) break;
      const msg = err instanceof Error ? err.message : String(err);
      onStatus?.(
        `Coprocessor still processing (${elapsed}s elapsed, retrying in ${Math.round(intervalMs / 1000)}s): ${msg.slice(0, 80)}`
      );
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  throw new Error(
    `${label} timed out after ${Math.round((Date.now() - startedAt) / 1000)}s: ${
      lastErr instanceof Error ? lastErr.message : String(lastErr)
    }`
  );
}

export function lookupClearBigInt(
  record: Record<string, unknown>,
  handle: string
): bigint {
  if (isZeroHandle(handle)) return 0n;
  if (record[handle] !== undefined) return BigInt(record[handle] as bigint | number | string);
  const lower = handle.toLowerCase();
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === lower && v !== undefined) {
      return BigInt(v as bigint | number | string);
    }
  }
  return 0n;
}
