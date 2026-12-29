/** Existing frontend-facing contracts; amount and status formats need backend agreement. */
export type AdminTransaction = { name: string; amount: string; status: string; matric: string; date: string; method: string; reference: string };
export type AdminBankPayment = { name: string; amount: string; status: string; matric: string; reference: string; date: string };
