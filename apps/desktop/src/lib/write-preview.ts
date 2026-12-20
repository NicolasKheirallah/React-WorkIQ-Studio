/** One sentence on what a known write tool would change, taken only from its arguments. */
const ACTIONS: Record<string, string> = {
  create_entity: 'create under',
  update_entity: 'update',
  delete_entity: 'delete',
  do_action: 'run an action on',
};

export function writePreview(toolName: string, args: Record<string, unknown>): string | null {
  const action = ACTIONS[toolName];
  const target = [args.entityUrl, args.parentUrl, args.actionUrl].find(
    (value): value is string => typeof value === 'string' && value !== '',
  );
  if (!action || !target) return null;
  let fields = '';
  try {
    const body: unknown = typeof args.jsonBody === 'string' ? JSON.parse(args.jsonBody) : null;
    if (body && typeof body === 'object') fields = Object.keys(body).slice(0, 8).join(', ');
  } catch {
    // Not JSON: the raw body is still shown below the preview.
  }
  return `Would ${action} ${target}${fields ? `, setting ${fields}` : ''}.`;
}
