declare const __APP_VERSION__: string | undefined;

/** The manifest version is injected by Vite (and Vitest falls back when it is not defined). */
export const APP_VERSION = typeof __APP_VERSION__ === 'undefined' ? '0.0.0-dev' : __APP_VERSION__;

export function appVersionLabel(version = APP_VERSION): string {
  return `${version} alpha`;
}
