import { describe, expect, it } from 'vitest';
import type { SourceFilesPort } from '../application/ports';
import { InvalidSourceRefError, SharePointDisabledError, SourceFileUnavailableError } from '../domain/errors';
import { RoutingSourceFiles } from './routing-source-files';

const graph: SourceFilesPort = {
  pollChanges: () => Promise.resolve({ files: [], deletedItemIds: [], nextToken: 'next' }),
  download: (ref) => Promise.resolve(new TextEncoder().encode(`graph:${ref}`)),
  describe: () => Promise.resolve(null),
};
const uploads = {
  put: () => Promise.resolve(),
  get: (key: string) => Promise.resolve(key === 'known' ? new Uint8Array([1]) : null),
};

describe('RoutingSourceFiles', () => {
  it('sends sp: references to Graph and upload: references to the upload store', async () => {
    const routing = new RoutingSourceFiles(graph, uploads);
    expect(new TextDecoder().decode(await routing.download('sp:42'))).toBe('graph:sp:42');
    expect(await routing.download('upload:known')).toEqual(new Uint8Array([1]));
    await expect(routing.download('upload:gone')).rejects.toBeInstanceOf(SourceFileUnavailableError);
    await expect(routing.download('weird')).rejects.toBeInstanceOf(InvalidSourceRefError);
  });

  it('with SharePoint off: no changes, SharePoint references refused, uploads still work', async () => {
    const routing = new RoutingSourceFiles(null, uploads);
    expect(await routing.pollChanges('t')).toEqual({ files: [], deletedItemIds: [], nextToken: 't' });
    await expect(routing.download('sp:42')).rejects.toBeInstanceOf(SharePointDisabledError);
    expect(await routing.download('upload:known')).toEqual(new Uint8Array([1]));
  });
});
