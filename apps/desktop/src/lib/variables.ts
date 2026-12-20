/**
 * `{{name}}` placeholders in tool arguments and endpoints, filled from the active environment just
 * before sending, so saved requests keep the placeholder. Variables are stored in plain text, so
 * anything that looks like a secret is refused.
 */
import { containsCredentialShape, isSensitiveKey } from '@workiq-studio/core';

export interface Environment {
  id: string;
  name: string;
  variables: Record<string, string>;
}

const NAME = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_.-]{0,63})\s*\}\}/g;

export function variableProblem(name: string, value: string): string | null {
  if (!NAME.test(name))
    return 'Start with a letter; then letters, digits, dot, dash or underscore.';
  if (isSensitiveKey(name) || containsCredentialShape(value)) {
    return 'Variables are stored in plain text, so secrets are not accepted here.';
  }
  return null;
}

export function resolveVariables<T>(
  input: T,
  variables: Record<string, string>,
): { value: T; missing: string[] } {
  const missing = new Set<string>();
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return value.replace(PLACEHOLDER, (placeholder, name: string) => {
        if (Object.hasOwn(variables, name)) return variables[name]!;
        missing.add(name);
        return placeholder;
      });
    }
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, walk(entry)]));
    }
    return value;
  };
  return { value: walk(input) as T, missing: [...missing] };
}
