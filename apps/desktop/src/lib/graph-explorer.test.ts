import { describe, expect, it } from 'vitest';
import {
  batchRows,
  demoGraph,
  entityTypes,
  graphLinks,
  permissionHint,
  PERMISSION_MAP,
  retryDelayMs,
} from './graph-explorer';

describe('graph explorer helpers', () => {
  it('suggests the permission for a known path and says nothing for others', () => {
    expect(permissionHint('GET', '/v1.0/me/messages?$top=1')).toContain('Mail.Read');
    expect(permissionHint('GET', '/beta/me')).toContain('User.Read');
    expect(permissionHint('POST', '/v1.0/me/sendMail')).toContain('Mail.Send');
    expect(permissionHint('GET', '/v1.0/unknownThing')).toBeNull();
    expect(PERMISSION_MAP.length).toBeGreaterThan(5);
  });

  it('finds paging and delta links', () => {
    expect(graphLinks(demoGraph('GET', '/v1.0/me/messages').body)).toMatchObject({
      next: expect.stringContaining('$skiptoken'),
    });
    expect(graphLinks({ '@odata.deltaLink': 'x' })).toEqual({ delta: 'x' });
  });
});

describe('batch, metadata and retry helpers', () => {
  it('lists batch replies and entity types', () => {
    expect(
      batchRows({
        responses: [
          { id: '2', status: 429 },
          { id: '1', status: 200 },
        ],
      }),
    ).toEqual([
      { id: '1', status: 200 },
      { id: '2', status: 429 },
    ]);
    expect(
      entityTypes(
        '<EntityType Name="user" BaseType="x"><Property Name="mail" Type="Edm.String"/><NavigationProperty Name="drive" Type="graph.drive"/></EntityType><EntityType Name="message"/>',
      ),
    ).toEqual([
      { name: 'message', properties: [] },
      { name: 'user', properties: ['mail: Edm.String', 'drive: graph.drive'] },
    ]);
  });

  it('waits only for throttled reads, within a bound', () => {
    expect(retryDelayMs('GET', 429, { 'retry-after': '2' }, 0)).toBe(2000);
    expect(retryDelayMs('GET', 503, {}, 1)).toBe(2000);
    expect(retryDelayMs('GET', 429, { 'retry-after': '3600' }, 0)).toBeNull();
    expect(retryDelayMs('POST', 429, {}, 0)).toBeNull();
    expect(retryDelayMs('GET', 500, {}, 0)).toBeNull();
    expect(retryDelayMs('GET', 429, {}, 2)).toBeNull();
  });
});
