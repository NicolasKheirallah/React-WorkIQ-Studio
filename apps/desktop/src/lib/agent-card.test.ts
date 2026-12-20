import { describe, expect, it } from 'vitest';
import { readAgentCard } from './agent-card';

describe('readAgentCard', () => {
  it('reads a 1.0 card and its interfaces', () => {
    const card = readAgentCard(
      JSON.stringify({
        name: 'Synthetic agent',
        version: '1',
        supportedInterfaces: [
          { url: 'https://a.example/a2a/', protocolBinding: 'JSONRPC', protocolVersion: '1.0' },
        ],
        capabilities: { streaming: true, pushNotifications: false },
        securitySchemes: { entra: {} },
        signatures: [{}],
        skills: [{ id: 's', name: 'Summarise', description: 'Summarises' }],
      }),
    );
    expect(card.dialect).toBe('1.0');
    expect(card.interfaces[0]!.url).toBe('https://a.example/a2a/');
    expect(card.capabilities).toEqual(['streaming']);
    expect(card.auth).toEqual(['entra']);
    expect(card.warnings).toEqual([]);
  });

  it('reads a 0.3 card and says what to look at', () => {
    const card = readAgentCard(
      '{"url":"http://a.example/x","protocolVersion":"0.3.0","additionalInterfaces":[{"url":"https://other.example/y","transport":"GRPC"}]}',
    );
    expect(card.dialect).toBe('0.3');
    expect(card.warnings.join(' ')).toMatch(/no name/i);
    expect(card.warnings.join(' ')).toMatch(/not use https/i);
    expect(card.warnings.join(' ')).toMatch(/more than one host/i);
    expect(card.warnings.join(' ')).toMatch(/not signed/i);
    expect(() => readAgentCard('[]')).toThrow('agent card');
  });
});
