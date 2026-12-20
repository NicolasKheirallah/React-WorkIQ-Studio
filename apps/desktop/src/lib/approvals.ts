/**
 * A record, on this device, of write calls you approved and how they ended. It is a convenience log
 * kept by the window, not a tamper-proof audit trail.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface Approval {
  at: string;
  tool: string;
  connection: string;
  outcome: string;
  preview?: string;
}

export const useApprovals = create<{ entries: Approval[] }>()(
  persist(() => ({ entries: [] as Approval[] }), { name: 'workiq-studio.approvals.v1' }),
);

export function recordApproval(entry: Omit<Approval, 'at'>): void {
  useApprovals.setState((state) => ({
    entries: [{ at: new Date().toISOString(), ...entry }, ...state.entries].slice(0, 500),
  }));
}
