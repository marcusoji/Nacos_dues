/** Existing frontend receipt presentation contract; not an API response schema. */
export type DashboardReceipt = {
  state: string; amount: string; reference: string; due: string; student: string; matric: string;
  department: string; faculty: string; method: string; date: string; time: string; signatures: [string, string];
};
