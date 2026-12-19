import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CatalogTool } from '@/lib/catalog';

interface Snapshot {
  id: string;
  takenAt: string;
  label: string;
  tools: CatalogTool[];
}

export const KEEP = 10;

export const useSnapshots = create<{ snapshots: Snapshot[] }>()(
  persist(() => ({ snapshots: [] as Snapshot[] }), { name: 'workiq-studio.catalog.v1' }),
);
