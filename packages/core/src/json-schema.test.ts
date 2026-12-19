import { describe, expect, it } from 'vitest';
import {
  buildDefaultArguments,
  describeFormFields,
  validateJsonSchema,
  type JsonSchema,
} from './json-schema';

const askSchema: JsonSchema = {
  type: 'object',
  properties: {
    question: { type: 'string', description: 'Natural-language question', minLength: 1 },
    agentId: { type: 'string' },
    timeZone: { type: 'string', enum: ['UTC', 'Europe/Stockholm'] },
  },
  required: ['question'],
  additionalProperties: false,
};

describe('buildDefaultArguments', () => {
  it('includes required fields with safe type defaults and omits optional fields', () => {
    expect(buildDefaultArguments(askSchema)).toEqual({ question: '' });
  });

  it('honours defaults, enums and nested required objects', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['safe', 'fast'] },
        flags: {
          type: 'object',
          properties: { dryRun: { type: 'boolean' } },
          required: ['dryRun'],
        },
        limit: { type: 'integer', minimum: 1 },
      },
      required: ['mode', 'flags', 'limit'],
    };
    expect(buildDefaultArguments(schema)).toEqual({
      mode: 'safe',
      flags: { dryRun: false },
      limit: 1,
    });
  });

  it('handles schemas with no object type or properties', () => {
    expect(buildDefaultArguments({})).toEqual({});
    expect(buildDefaultArguments({ type: 'object' })).toEqual({});
  });
});

describe('validateJsonSchema', () => {
  it('accepts a valid arguments object', () => {
    expect(validateJsonSchema(askSchema, { question: 'What meetings do I have?' }).valid).toBe(
      true,
    );
  });

  it('reports required, type, enum, additional property and length issues by path', () => {
    const result = validateJsonSchema(askSchema, { agentId: 7, timeZone: 'Mars', extra: true });
    expect(result.valid).toBe(false);
    expect(result.errors.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(['$.question', '$.agentId', '$.timeZone', '$.extra']),
    );
  });

  it('validates array item schemas and constraints', () => {
    const schema: JsonSchema = {
      type: 'object',
      properties: {
        entityUrls: { type: 'array', items: { type: 'string', pattern: '^/' }, minItems: 1 },
      },
      required: ['entityUrls'],
    };
    expect(validateJsonSchema(schema, { entityUrls: ['/me/messages'] }).valid).toBe(true);
    const invalid = validateJsonSchema(schema, { entityUrls: ['me/messages'] });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors[0]?.path).toMatch(/\$\.entityUrls\[0\]/);
  });

  it('resolves local $ref definitions and enforces numeric bounds', () => {
    const schema: JsonSchema = {
      $defs: { count: { type: 'integer', minimum: 1, maximum: 5 } },
      type: 'object',
      properties: { count: { $ref: '#/$defs/count' } },
      required: ['count'],
    };
    expect(validateJsonSchema(schema, { count: 3 }).valid).toBe(true);
    expect(validateJsonSchema(schema, { count: 6 }).valid).toBe(false);
    expect(validateJsonSchema(schema, { count: 1.5 }).valid).toBe(false);
  });

  it('supports oneOf and anyOf for simple alternatives', () => {
    const schema: JsonSchema = {
      oneOf: [{ type: 'string' }, { type: 'integer' }],
    };
    expect(validateJsonSchema(schema, 'x').valid).toBe(true);
    expect(validateJsonSchema(schema, 4).valid).toBe(true);
    expect(validateJsonSchema(schema, true).valid).toBe(false);
  });

  it('reports keywords it cannot enforce instead of claiming full validation', () => {
    const schema: JsonSchema = {
      type: 'string',
      format: 'email',
      contentEncoding: 'base64',
    };
    const result = validateJsonSchema(schema, 'definitely not an email');
    expect(result.valid).toBe(true);
    expect(result.unvalidatedKeywords).toEqual(
      expect.arrayContaining(['format', 'contentEncoding']),
    );
  });

  it('flags unresolved external refs as unvalidated', () => {
    const result = validateJsonSchema({ $ref: 'https://example.invalid/schema.json' }, {});
    expect(result.unvalidatedKeywords).toContain('externalOrUnresolved$ref');
  });
});

describe('describeFormFields', () => {
  it('returns ordered top-level metadata for the compact form', () => {
    const fields = describeFormFields(askSchema);
    expect(fields.map((field) => field.name)).toEqual(['question', 'agentId', 'timeZone']);
    expect(fields[0]).toMatchObject({ name: 'question', required: true, type: 'string' });
    expect(fields[2]?.enumValues).toEqual(['UTC', 'Europe/Stockholm']);
  });

  it('marks nested objects for JSON editing', () => {
    const fields = describeFormFields({
      type: 'object',
      properties: { capabilities: { type: 'object', properties: { people: { type: 'array' } } } },
    });
    expect(fields[0]).toMatchObject({ name: 'capabilities', type: 'object', nestedObject: true });
  });
});
