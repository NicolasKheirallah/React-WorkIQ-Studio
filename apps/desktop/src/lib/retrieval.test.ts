import { describe, expect, it } from 'vitest';
import {
  buildSyntheticRetrievalResult,
  DEFAULT_RETRIEVAL_DRAFT,
  MAX_CONNECTION_IDS,
  MAX_FILTER_CHARS,
  MAX_METADATA_FIELDS,
  parseList,
  orderHits,
  readRetrievalHits,
  requiredScopesForDataSource,
  retrievalDraftProblem,
  retrievalPayload,
} from './retrieval';

describe('retrieval form and payload helpers', () => {
  it('parses comma/newline lists with trimming and deduplication', () => {
    expect(parseList(' title, author\nTitle, ,author , ')).toEqual(['title', 'author', 'Title']);
    expect(parseList('  ')).toEqual([]);
  });

  it('accepts the default draft and edge limits', () => {
    expect(retrievalDraftProblem(DEFAULT_RETRIEVAL_DRAFT)).toBeNull();
    const edge = {
      ...DEFAULT_RETRIEVAL_DRAFT,
      queryString: 'a'.repeat(1500),
      maximumNumberOfResults: '1',
      resourceMetadata: 'm'.repeat(256),
      filterExpression: 'f'.repeat(2000),
      dataSource: 'externalItem' as const,
      connectionIds: 'c'.repeat(256),
    };
    expect(retrievalDraftProblem(edge)).toBeNull();
  });

  it('rejects out-of-bounds query, max results, filter and metadata inputs', () => {
    expect(retrievalDraftProblem({ ...DEFAULT_RETRIEVAL_DRAFT, queryString: '   ' })).toContain(
      'Enter a natural-language query',
    );
    expect(
      retrievalDraftProblem({ ...DEFAULT_RETRIEVAL_DRAFT, queryString: 'a'.repeat(1501) }),
    ).toContain('at most 1,500');
    for (const bad of ['0', '26', '1.5', '3.0e1', 'abc', '']) {
      expect(
        retrievalDraftProblem({ ...DEFAULT_RETRIEVAL_DRAFT, maximumNumberOfResults: bad }),
      ).toContain('whole number');
    }
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVAL_DRAFT,
        resourceMetadata: Array.from(
          { length: MAX_METADATA_FIELDS + 1 },
          (_, i) => `field${i}`,
        ).join(','),
      }),
    ).toContain('at most 25');
    expect(
      retrievalDraftProblem({ ...DEFAULT_RETRIEVAL_DRAFT, resourceMetadata: 'm'.repeat(257) }),
    ).toContain('256');
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVAL_DRAFT,
        filterExpression: 'f'.repeat(MAX_FILTER_CHARS + 1),
      }),
    ).toContain('safety limit');
  });

  it('only allows connector IDs with externalItem and bounds them', () => {
    expect(
      retrievalDraftProblem({ ...DEFAULT_RETRIEVAL_DRAFT, connectionIds: 'ContosoITServiceNowKB' }),
    ).toContain('only be used');
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVAL_DRAFT,
        dataSource: 'externalItem',
        connectionIds: 'ContosoITServiceNowKB',
      }),
    ).toBeNull();
    const tooMany = Array.from({ length: MAX_CONNECTION_IDS + 1 }, (_, i) => `c${i}`).join(',');
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVAL_DRAFT,
        dataSource: 'externalItem',
        connectionIds: tooMany,
      }),
    ).toContain('At most 50');
    expect(
      retrievalDraftProblem({
        ...DEFAULT_RETRIEVAL_DRAFT,
        dataSource: 'externalItem',
        connectionIds: 'c'.repeat(257),
      }),
    ).toContain('256');
  });

  it('builds omitting optional fields and includes connector ids only where valid', () => {
    expect(retrievalPayload(DEFAULT_RETRIEVAL_DRAFT)).toEqual({
      queryString: DEFAULT_RETRIEVAL_DRAFT.queryString,
      dataSource: 'sharePoint',
      maximumNumberOfResults: 10,
      resourceMetadata: ['title', 'author'],
    });
    const connector = retrievalPayload({
      ...DEFAULT_RETRIEVAL_DRAFT,
      queryString: '  vpn access  ',
      dataSource: 'externalItem',
      resourceMetadata: '',
      maximumNumberOfResults: '25',
      filterExpression: '  ',
      connectionIds: 'ContosoITServiceNowKB, ContosoHRServiceNowKB',
    });
    expect(connector).toEqual({
      queryString: 'vpn access',
      dataSource: 'externalItem',
      maximumNumberOfResults: 25,
      connectionIds: ['ContosoITServiceNowKB', 'ContosoHRServiceNowKB'],
    });
    expect(requiredScopesForDataSource('sharePoint')).toEqual(['Files.Read.All', 'Sites.Read.All']);
    expect(requiredScopesForDataSource('oneDriveBusiness')).toEqual([
      'Files.Read.All',
      'Sites.Read.All',
    ]);
    expect(requiredScopesForDataSource('externalItem')).toEqual(['ExternalItem.Read.All']);
  });
});

describe('defensive retrieval response parsing', () => {
  it('reads hits, object sensitivity labels, metadata and optional relevance scores', () => {
    const read = readRetrievalHits({
      retrievalHits: [
        {
          webUrl: 'https://contoso.example/a',
          resourceType: 'driveItem',
          sensitivityLabel: { displayName: 'Synthetic — Internal', isEncrypted: false },
          resourceMetadata: { title: 'Design guide', author: 'Synthetic author', numeric: 7 },
          extracts: [
            { text: 'First extract', relevanceScore: 0.87 },
            { text: 'No score extract', relevanceScore: null },
            { notText: 'ignored' },
            'also ignored',
          ],
          unknownField: { preservedInRawJson: true },
        },
        'not an object',
      ],
    });
    expect(read.shapeWarning).toContain('1 retrievalHits entry');
    expect(read.hits).toHaveLength(1);
    expect(read.hits[0]).toEqual({
      webUrl: 'https://contoso.example/a',
      resourceType: 'driveItem',
      sensitivityLabelDisplayName: 'Synthetic — Internal',
      resourceMetadata: { title: 'Design guide', author: 'Synthetic author' },
      extracts: [{ text: 'First extract', relevanceScore: 0.87 }, { text: 'No score extract' }],
    });
  });

  it('reports missing retrievalHits without throwing', () => {
    expect(readRetrievalHits({}).shapeWarning).toContain('did not include a retrievalHits array');
    expect(readRetrievalHits(null).hits).toEqual([]);
    expect(readRetrievalHits({ retrievalHits: [] })).toEqual({ hits: [], shapeWarning: null });
  });

  it('reads beta page numbers and only safe, valid thumbnail media types', () => {
    const read = readRetrievalHits({
      retrievalHits: [
        {
          webUrl: 'https://contoso.example/beta',
          extracts: [{ text: 'Beta extract', pageNumbers: [2, 2, 'bad', 0, 3] }],
          thumbnails: [
            {
              pageNumber: 2,
              mediaType: 'image/png',
              content:
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
            },
            { pageNumber: 3, mimeType: 'image/jpeg', content: ' /9j/4AAQSkZJRg== ' },
            { pageNumber: 4, mediaType: 'image/svg+xml', content: 'PHN2Zz48L3N2Zz4=' },
            { mediaType: 'image/png', content: 'not base64!!' },
          ],
        },
      ],
    });
    expect(read.hits[0]?.extracts[0]?.pageNumbers).toEqual([2, 3]);
    expect(read.hits[0]?.thumbnails).toEqual([
      {
        pageNumber: 2,
        mediaType: 'image/png',
        dataUrl:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      },
      {
        pageNumber: 3,
        mediaType: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      },
    ]);
    expect(read.hits[0]?.thumbnailWarnings).toHaveLength(1);
    expect(read.hits[0]?.thumbnailWarnings?.[0]).toContain('2 thumbnails omitted');
  });

  it('synthetic beta responses add page numbers and a labelled image only when requested', () => {
    const v1 = readRetrievalHits(buildSyntheticRetrievalResult(DEFAULT_RETRIEVAL_DRAFT).result);
    expect(v1.hits[0]?.extracts[0]?.pageNumbers).toBeUndefined();
    expect(v1.hits[0]?.thumbnails).toBeUndefined();

    const beta = readRetrievalHits(
      buildSyntheticRetrievalResult(DEFAULT_RETRIEVAL_DRAFT, { apiVersion: 'beta' }).result,
    );
    expect(beta.hits[0]?.extracts[0]?.pageNumbers).toEqual([1]);
    expect(beta.hits[0]?.thumbnails).toBeUndefined();

    const withImages = readRetrievalHits(
      buildSyntheticRetrievalResult(DEFAULT_RETRIEVAL_DRAFT, {
        apiVersion: 'beta',
        includeThumbnails: true,
      }).result,
    );
    expect(withImages.hits).toHaveLength(3);
    expect(withImages.hits[0]?.thumbnails?.[0]).toMatchObject({
      pageNumber: 1,
      mediaType: 'image/png',
    });
    expect(withImages.hits[0]?.thumbnails?.[0]?.dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('synthetic responses are shaped like Graph responses and honor data source and metadata', () => {
    const sharePoint = buildSyntheticRetrievalResult(DEFAULT_RETRIEVAL_DRAFT);
    const read = readRetrievalHits(sharePoint.result);
    expect(read.shapeWarning).toBeNull();
    expect(read.hits).toHaveLength(3);
    expect(read.hits[0]?.resourceMetadata).toEqual({
      title: 'Design system contribution guide (synthetic)',
      author: 'Contoso Design Ops (synthetic)',
    });
    expect(read.hits[0]?.extracts[0]?.relevanceScore).toBe(0.91);
    expect(read.hits[0]?.sensitivityLabelDisplayName).toContain('Synthetic');

    const noMetadata = readRetrievalHits(
      buildSyntheticRetrievalResult({ ...DEFAULT_RETRIEVAL_DRAFT, resourceMetadata: '' }).result,
    );
    expect(noMetadata.hits[0]?.resourceMetadata).toEqual({});

    const connector = readRetrievalHits(
      buildSyntheticRetrievalResult({
        ...DEFAULT_RETRIEVAL_DRAFT,
        dataSource: 'externalItem',
        resourceMetadata: 'title',
      }).result,
    );
    expect(connector.hits).toHaveLength(2);
    expect(connector.hits[0]?.resourceType).toBe('externalItem');
    expect(connector.hits[0]?.resourceMetadata).toEqual({
      title: 'Service Hub — How to request design tool access (synthetic connector)',
    });
    // Connector extract #2 has no relevanceScore: the UI must not invent one.
    expect(connector.hits[1]?.extracts[0]?.relevanceScore).toBeUndefined();

    const oneDrive = readRetrievalHits(
      buildSyntheticRetrievalResult({ ...DEFAULT_RETRIEVAL_DRAFT, dataSource: 'oneDriveBusiness' })
        .result,
    );
    expect(oneDrive.hits).toHaveLength(2);
  });
});

describe('orderHits', () => {
  const hit = (webUrl: string, score?: number) => ({
    webUrl,
    resourceMetadata: {},
    extracts: [{ text: 'x', ...(score === undefined ? {} : { relevanceScore: score }) }],
  });
  const hits = [hit('https://b', 0.2), hit('https://c'), hit('https://a', 0.9)];

  it('keeps the returned position while reordering', () => {
    expect(orderHits(hits, 'returned').map((row) => row.index)).toEqual([0, 1, 2]);
    expect(orderHits(hits, 'score').map((row) => row.index)).toEqual([2, 0, 1]);
    expect(orderHits(hits, 'address').map((row) => row.index)).toEqual([2, 0, 1]);
  });
});
