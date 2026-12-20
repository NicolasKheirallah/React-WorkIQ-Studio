import { DEFAULT_SHORTCUTS, type Shortcuts } from '@/lib/shortcuts';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Environment } from '@/lib/variables';
import { newId } from '@workiq-studio/core';
import { defaultScopes } from '@/lib/scopes';
import type { ThemePreference } from '@/theme';

export type McpTransportKind = 'demo' | 'http' | 'stdio';

export interface ConnectionProfile {
  id: string;
  name: string;
  clientId: string;
  tenant: string;
  scopes: string[];
  /** MCP endpoint this profile is used with; the Work IQ one when empty. */
  endpoint?: string;
  createdAt: string;
  updatedAt: string;
}

export interface McpTransportConfig {
  kind: McpTransportKind;
  endpoint?: string;
  profileId?: string;
  command?: string;
  args?: string[];
  label?: string;
}

export interface AppSettings {
  theme: ThemePreference;
  density: 'comfortable' | 'compact';
  readOnlyMode: boolean;
  persistResponseBodies: boolean;
  redactEmails: boolean;
  /** Opt-in: save redacted render/window error diagnostics locally. Never uploaded. */
  localCrashReports: boolean;
  /** Newest traces to keep; 0 keeps everything. */
  traceRetention: number;
  layouts: Record<string, Record<string, number>>;
  layoutEpoch: number;
  /** Left menu as an icon rail; null lets the window width decide. */
  sidebarCollapsed: boolean | null;
  lastMcpTransport: McpTransportConfig;
  environments: Environment[];
  activeEnvironmentId: string | null;
  checklistDismissed: boolean;
  /** Profile the live pages start from, chosen in the top bar or on a page; empty picks one. */
  activeProfileId: string;
  /** Which optional fields the trace list shows. */
  traceColumns: TraceColumn[];
  shortcuts: Shortcuts;
}

export const TRACE_COLUMNS = ['time', 'duration', 'status', 'error'] as const;
export type TraceColumn = (typeof TRACE_COLUMNS)[number];

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastMessage {
  id: string;
  tone: ToastTone;
  title: string;
  body?: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  density: 'comfortable',
  readOnlyMode: true,
  persistResponseBodies: true,
  redactEmails: false,
  localCrashReports: false,
  traceRetention: 0,
  layouts: {},
  layoutEpoch: 0,
  sidebarCollapsed: null,
  lastMcpTransport: { kind: 'demo', label: 'Offline demo' },
  environments: [],
  activeEnvironmentId: null,
  checklistDismissed: false,
  activeProfileId: '',
  traceColumns: [...TRACE_COLUMNS],
  shortcuts: DEFAULT_SHORTCUTS,
};

/** Values for `{{name}}` placeholders; empty when no environment is active. */
export function activeVariables(settings: AppSettings): Record<string, string> {
  return (
    settings.environments.find((entry) => entry.id === settings.activeEnvironmentId)?.variables ??
    {}
  );
}

interface AppState {
  profiles: ConnectionProfile[];
  settings: AppSettings;
  toasts: ToastMessage[];
  upsertProfile: (profile: ConnectionProfile) => void;
  deleteProfile: (profileId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  setTheme: (theme: ThemePreference) => void;
  setReadOnlyMode: (value: boolean) => void;
  setLastTransport: (transport: McpTransportConfig) => void;
  saveLayout: (groupId: string, layout: Record<string, number>) => void;
  resetLayouts: () => void;
  applyLayout: (groupId: string, layout: Record<string, number>) => void;
  addToast: (toast: Omit<ToastMessage, 'id'>) => string;
  dismissToast: (id: string) => void;
}

export function createProfile(name: string, clientId = '', tenant = ''): ConnectionProfile {
  const now = new Date().toISOString();
  return {
    id: newId('profile'),
    name: name.trim() || 'New Microsoft 365 connection',
    clientId: clientId.trim(),
    tenant: tenant.trim() || 'common',
    scopes: defaultScopes(),
    createdAt: now,
    updatedAt: now,
  };
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      profiles: [],
      settings: DEFAULT_SETTINGS,
      toasts: [],
      upsertProfile: (profile) =>
        set((state) => {
          const exists = state.profiles.some((candidate) => candidate.id === profile.id);
          return {
            profiles: exists
              ? state.profiles.map((candidate) =>
                  candidate.id === profile.id ? profile : candidate,
                )
              : [...state.profiles, profile],
          };
        }),
      deleteProfile: (profileId) =>
        set((state) => ({
          profiles: state.profiles.filter((profile) => profile.id !== profileId),
        })),
      updateSettings: (patch) =>
        set((state) => ({
          settings: { ...state.settings, ...patch },
        })),
      setTheme: (theme) =>
        set((state) => ({
          settings: { ...state.settings, theme },
        })),
      setReadOnlyMode: (readOnlyMode) =>
        set((state) => ({
          settings: { ...state.settings, readOnlyMode },
        })),
      setLastTransport: (lastMcpTransport) =>
        set((state) => ({
          settings: { ...state.settings, lastMcpTransport },
        })),
      saveLayout: (groupId, layout) =>
        set((state) => ({
          settings: {
            ...state.settings,
            layouts: { ...state.settings.layouts, [groupId]: layout },
          },
        })),
      applyLayout: (groupId, layout) =>
        set((state) => ({
          settings: {
            ...state.settings,
            layouts: { ...state.settings.layouts, [groupId]: layout },
            // Remounts the panel group so the new sizes take effect.
            layoutEpoch: state.settings.layoutEpoch + 1,
          },
        })),
      resetLayouts: () =>
        set((state) => ({
          settings: {
            ...state.settings,
            layouts: {},
            layoutEpoch: state.settings.layoutEpoch + 1,
          },
        })),
      addToast: (toast) => {
        const id = newId('toast');
        set((state) => ({ toasts: [...state.toasts.slice(-1), { ...toast, id }] }));
        return id;
      },
      dismissToast: (id) =>
        set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
    }),
    {
      name: 'workiq-studio.app.v1',
      version: 1,
      partialize: (state) => ({ profiles: state.profiles, settings: state.settings }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as {
          profiles?: ConnectionProfile[];
          settings?: Partial<AppSettings>;
        };
        return {
          ...current,
          profiles: Array.isArray(saved.profiles) ? saved.profiles : current.profiles,
          settings: {
            ...DEFAULT_SETTINGS,
            ...current.settings,
            ...(saved.settings ?? {}),
          },
        };
      },
    },
  ),
);

export function activeProfileForTransport(
  profiles: ConnectionProfile[],
  transport: McpTransportConfig,
): ConnectionProfile | undefined {
  return transport.profileId
    ? profiles.find((profile) => profile.id === transport.profileId)
    : undefined;
}
