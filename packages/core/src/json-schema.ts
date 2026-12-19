/**
 * A deliberately bounded JSON Schema reader for MCP tool argument forms.
 *
 * It validates the common draft 2020-12 subset used by developer tools and reports which
 * keywords it could not enforce. It is never presented as a complete JSON Schema validator.
 */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface JsonSchema {
  $schema?: string;
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
  definitions?: Record<string, JsonSchema>;
  type?: string | string[];
  title?: string;
  description?: string;
  default?: unknown;
  enum?: unknown[];
  const?: unknown;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  allOf?: JsonSchema[];
  format?: string;
  [key: string]: unknown;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  /** Keywords present in the schema that this bounded validator does not enforce. */
  unvalidatedKeywords: string[];
}

export interface FormField {
  name: string;
  required: boolean;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'any';
  description?: string;
  enumValues?: unknown[];
  defaultValue?: unknown;
  nestedObject?: boolean;
}

const UNVALIDATED_KEYWORDS = [
  'patternProperties',
  'dependentRequired',
  'dependentSchemas',
  'dependencies',
  'if',
  'then',
  'else',
  'contains',
  'minContains',
  'maxContains',
  'prefixItems',
  'unevaluatedProperties',
  'unevaluatedItems',
  'propertyNames',
  'not',
  'contentEncoding',
  'contentMediaType',
  'format',
] as const;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function resolveRef(ref: string, root: JsonSchema): JsonSchema | undefined {
  if (!ref.startsWith('#/')) return undefined;
  const parts = ref
    .slice(2)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
  let current: unknown = root;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current && typeof current === 'object' ? (current as JsonSchema) : undefined;
}

function typesOf(schema: JsonSchema): string[] {
  if (Array.isArray(schema.type))
    return schema.type.filter((value): value is string => typeof value === 'string');
  if (typeof schema.type === 'string') return [schema.type];
  return [];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function valueMatchesType(value: unknown, type: string): boolean {
  switch (type) {
    case 'object':
      return isPlainObject(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
    default:
      // Unknown type names cannot be enforced by this validator.
      return true;
  }
}

function resolve(schema: JsonSchema, root: JsonSchema, seen = new Set<string>()): JsonSchema {
  if (!schema.$ref) return schema;
  if (seen.has(schema.$ref)) return schema;
  seen.add(schema.$ref);
  const target = resolveRef(schema.$ref, root);
  return target ? resolve(target, root, seen) : schema;
}

function validateNode(
  inputSchema: JsonSchema,
  value: unknown,
  root: JsonSchema,
  path: string,
  errors: ValidationIssue[],
  unvalidated: Set<string>,
  depth: number,
): void {
  if (depth > 48) {
    unvalidated.add('deeplyNestedSchema');
    return;
  }
  const schema = resolve(inputSchema, root);

  for (const keyword of UNVALIDATED_KEYWORDS) {
    if (keyword in schema) unvalidated.add(keyword);
  }

  if (schema.$ref && !resolveRef(schema.$ref, root)) {
    unvalidated.add('externalOrUnresolved$ref');
    return;
  }

  if (Array.isArray(schema.allOf)) {
    for (const part of schema.allOf) {
      validateNode(part, value, root, path, errors, unvalidated, depth + 1);
    }
  }
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    const matches = schema.anyOf.filter((part) => checkValidity(part, value, root, depth + 1));
    if (matches.length === 0)
      errors.push({ path, message: 'Value does not match any allowed schema' });
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    const matches = schema.oneOf.filter((part) =>
      checkValidity(part, value, root, depth + 1),
    ).length;
    if (matches !== 1)
      errors.push({ path, message: 'Value must match exactly one allowed schema' });
  }
  if ('not' in schema) {
    unvalidated.add('not');
  }

  if (schema.const !== undefined && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    errors.push({ path, message: `Value must equal ${JSON.stringify(schema.const)}` });
  }
  if (
    Array.isArray(schema.enum) &&
    !schema.enum.some((item) => JSON.stringify(item) === JSON.stringify(value))
  ) {
    errors.push({
      path,
      message: `Value must be one of: ${schema.enum.map((v) => JSON.stringify(v)).join(', ')}`,
    });
  }

  const declaredTypes = typesOf(schema);
  if (declaredTypes.length > 0) {
    const knownTypes = declaredTypes.filter((type) =>
      ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'].includes(type),
    );
    if (knownTypes.length !== declaredTypes.length) unvalidated.add('unknownType');
    if (knownTypes.length > 0 && !declaredTypes.some((type) => valueMatchesType(value, type))) {
      errors.push({
        path,
        message: `Expected ${declaredTypes.join(' or ')}, received ${describeType(value)}`,
      });
      return;
    }
  }

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      errors.push({ path, message: `Must be at least ${schema.minLength} characters` });
    }
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
      errors.push({ path, message: `Must be at most ${schema.maxLength} characters` });
    }
    if (typeof schema.pattern === 'string') {
      try {
        if (!new RegExp(schema.pattern).test(value))
          errors.push({ path, message: `Must match pattern ${schema.pattern}` });
      } catch {
        unvalidated.add('invalidPattern');
      }
    }
  }

  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      errors.push({ path, message: `Must be >= ${schema.minimum}` });
    }
    if (typeof schema.maximum === 'number' && value > schema.maximum) {
      errors.push({ path, message: `Must be <= ${schema.maximum}` });
    }
    if (typeof schema.exclusiveMinimum === 'number' && value <= schema.exclusiveMinimum) {
      errors.push({ path, message: `Must be > ${schema.exclusiveMinimum}` });
    }
    if (typeof schema.exclusiveMaximum === 'number' && value >= schema.exclusiveMaximum) {
      errors.push({ path, message: `Must be < ${schema.exclusiveMaximum}` });
    }
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      errors.push({ path, message: `Must contain at least ${schema.minItems} item(s)` });
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      errors.push({ path, message: `Must contain at most ${schema.maxItems} item(s)` });
    }
    if (schema.items) {
      value.forEach((item, index) =>
        validateNode(
          schema.items!,
          item,
          root,
          `${path}[${index}]`,
          errors,
          unvalidated,
          depth + 1,
        ),
      );
    }
  }

  if (isPlainObject(value)) {
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) {
      if (!(key in value))
        errors.push({ path: `${path}.${key}`, message: 'Required property is missing' });
    }
    const properties = schema.properties ?? {};
    for (const [key, childSchema] of Object.entries(properties)) {
      if (key in value) {
        validateNode(
          childSchema,
          value[key],
          root,
          `${path}.${key}`,
          errors,
          unvalidated,
          depth + 1,
        );
      }
    }
    if (schema.additionalProperties !== undefined) {
      for (const key of Object.keys(value)) {
        if (key in properties) continue;
        if (schema.additionalProperties === false) {
          errors.push({ path: `${path}.${key}`, message: 'Additional properties are not allowed' });
        } else if (isPlainObject(schema.additionalProperties)) {
          validateNode(
            schema.additionalProperties as JsonSchema,
            value[key],
            root,
            `${path}.${key}`,
            errors,
            unvalidated,
            depth + 1,
          );
        }
      }
    }
  }
}

function checkValidity(schema: JsonSchema, value: unknown, root: JsonSchema, depth = 0): boolean {
  const errors: ValidationIssue[] = [];
  validateNode(schema, value, root, '$', errors, new Set<string>(), depth);
  return errors.length === 0;
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

/**
 * Validate against the supported subset. `unvalidatedKeywords` must be surfaced in the UI when
 * non-empty: the server remains the authority for constraints this function cannot enforce.
 */
export function validateJsonSchema(schema: JsonSchema, value: unknown): ValidationResult {
  const errors: ValidationIssue[] = [];
  const unvalidated = new Set<string>();
  validateNode(schema, value, schema, '$', errors, unvalidated, 0);
  return { valid: errors.length === 0, errors, unvalidatedKeywords: [...unvalidated] };
}

function valueForField(schema: JsonSchema, root: JsonSchema, depth: number): unknown {
  const resolved = resolve(schema, root);
  if (resolved.default !== undefined) return clone(resolved.default);
  if (resolved.enum && resolved.enum.length > 0) return clone(resolved.enum[0]);
  if (resolved.const !== undefined) return clone(resolved.const);
  const type = typesOf(resolved)[0];
  switch (type) {
    case 'object': {
      const output: Record<string, unknown> = {};
      for (const key of resolved.required ?? []) {
        const child = resolved.properties?.[key];
        if (child) output[key] = valueForField(child, root, depth + 1);
      }
      return output;
    }
    case 'array':
      return [];
    case 'boolean':
      return false;
    case 'number':
    case 'integer':
      return typeof resolved.minimum === 'number' ? resolved.minimum : 0;
    case 'string':
      return '';
    default:
      return null;
  }
}

/**
 * Build a starting arguments object from required properties only.
 * Optional fields are omitted so the first invocation is valid in the common case.
 */
export function buildDefaultArguments(schema: JsonSchema): Record<string, unknown> {
  const resolved = resolve(schema, schema);
  if (resolved.type !== 'object' && !Array.isArray(resolved.type)) return {};
  const output: Record<string, unknown> = {};
  for (const key of resolved.required ?? []) {
    const child = resolved.properties?.[key];
    if (child) output[key] = valueForField(child, schema, 0);
  }
  return output;
}

/** Describe top-level fields for a compact form. Nested arrays/objects stay JSON-edited. */
export function describeFormFields(schema: JsonSchema): FormField[] {
  const resolved = resolve(schema, schema);
  const properties = resolved.properties ?? {};
  const required = new Set(resolved.required ?? []);
  return Object.entries(properties).map(([name, rawChild]) => {
    const child = resolve(rawChild, schema);
    const types = typesOf(child);
    const type =
      types.find((candidate) =>
        ['string', 'number', 'integer', 'boolean', 'array', 'object'].includes(candidate),
      ) ?? 'any';
    return {
      name,
      required: required.has(name),
      type: type as FormField['type'],
      description: child.description,
      enumValues: Array.isArray(child.enum) ? child.enum : undefined,
      defaultValue: child.default,
      nestedObject: type === 'object',
    };
  });
}

/** Return a human-friendly summary of a schema for tool discovery. */
export function countSchemaProperties(schema: JsonSchema | undefined): number {
  if (!schema) return 0;
  const resolved = resolve(schema, schema);
  return Object.keys(resolved.properties ?? {}).length;
}
