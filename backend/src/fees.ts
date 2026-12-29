export type Rate = { bps: number; flat: number; waiveBelow: number; cap: number };
export const fee = (total: number, r: Rate) => Math.min(r.cap, Math.ceil(total * r.bps / 10000) + (total < r.waiveBelow ? 0 : r.flat));
/** Smallest total (kobo) that still leaves `net` after Paystack's fee. */
export function grossUp(net: number, r: Rate) {
  let lo = net, hi = net + r.cap;
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (mid - fee(mid, r) >= net) hi = mid; else lo = mid + 1; }
  return lo;
}
