/** Offline rules for common sign-in and permission errors: what it means and what to do. */
export interface Explanation {
  code: string;
  cause: string;
  fix: string;
}

const AADSTS: Record<string, [cause: string, fix: string]> = {
  '65001': [
    'Nobody has consented to the requested permissions.',
    'Ask an administrator to grant consent, then sign in again.',
  ],
  '90094': [
    'These permissions need an administrator’s consent.',
    'Send an administrator the consent link from the Permissions card.',
  ],
  '700016': [
    'The application ID was not found in this tenant.',
    'Check the client ID and tenant in the profile.',
  ],
  '50011': [
    'The redirect address is not registered for this app.',
    'Add http://localhost as a “Mobile and desktop applications” redirect URI.',
  ],
  '7000218': [
    'The sign-in service expected a client secret.',
    'Turn on “Allow public client flows” for the app registration.',
  ],
  '50020': [
    'The account does not exist in this tenant.',
    'Sign in with an account from the tenant, or invite it as a guest.',
  ],
  '90002': ['The tenant was not found.', 'Use the tenant ID or a verified domain name.'],
  '50076': [
    'Multifactor authentication is required.',
    'Sign in again and complete the extra verification.',
  ],
  '50079': [
    'The account must register multifactor authentication.',
    'Register a verification method, then sign in again.',
  ],
  '53000': [
    'Conditional Access requires a compliant device.',
    'Use a compliant device, or ask an administrator about the policy.',
  ],
  '53003': [
    'Conditional Access blocked the sign-in.',
    'Ask an administrator which policy applied in the sign-in logs.',
  ],
  '70011': [
    'A requested scope is not valid.',
    'Check the scopes in the profile; one token covers one resource.',
  ],
  '650057': [
    'The app registration does not list the requested resource.',
    'Add the API permission to the registration and grant consent.',
  ],
  '500011': [
    'The API is not set up in this tenant.',
    'An administrator has to enable the service before it can issue tokens.',
  ],
  '50105': [
    'The user is not assigned to the application.',
    'Assign the user, or turn off “Assignment required”.',
  ],
  '700082': ['The stored sign-in has expired.', 'Sign out and sign in again.'],
  '70008': ['The stored sign-in has expired.', 'Sign out and sign in again.'],
};

export function explainError(text: string): Explanation[] {
  const found: Explanation[] = [];
  for (const [, code] of text.matchAll(/AADSTS(\d{4,7})/g)) {
    const rule = AADSTS[code!];
    if (rule && !found.some((entry) => entry.code === `AADSTS${code}`)) {
      found.push({ code: `AADSTS${code}`, cause: rule[0], fix: rule[1] });
    }
  }
  if (
    /valid licen[sc]e|not licensed|licen[sc]e (is )?required|spending policy|copilot credits/i.test(
      text,
    )
  ) {
    found.push({
      code: 'licence',
      cause: 'The service refused the call for licensing or billing.',
      fix: 'For Work IQ, ask an administrator to turn on Copilot Credits billing and add you to a spending policy that includes the Work IQ API. The Copilot APIs on Microsoft Graph (Chat, Search, Retrieval) need a Microsoft 365 Copilot licence; Retrieval also has a pay-as-you-go preview that does not cover OneDrive.',
    });
  }
  return found;
}
