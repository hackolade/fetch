const assert = require('node:assert');
const { createServer } = require('node:http');
const { after, before, beforeEach, describe, it, mock } = require('node:test');
const { text } = require('node:stream/consumers');

const { AnonymousCredential, BlobServiceClient } = require('@azure/storage-blob');

const { hckFetchAzureStorageHttpClient } = require('../dist/cjs/index.js');

describe('hckFetchAzureStorageHttpClient', () => {
  // Outside Electron, hckFetch() calls the global fetch()
  const fetchMock = mock.method(globalThis, 'fetch');
  let server;
  let blobService;
  let received;
  let handler;

  before(async () => {
    server = createServer((request, response) => {
      received.push(request);
      handler(request, response);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    blobService = new BlobServiceClient(`http://127.0.0.1:${port}/account`, new AnonymousCredential(), {
      httpClient: hckFetchAzureStorageHttpClient(),
      retryOptions: { maxTries: 2, retryDelayInMs: 1, maxRetryDelayInMs: 1 },
    });
  });

  after(async () => {
    await new Promise(resolve => server.close(resolve));
  });

  beforeEach(() => {
    received = [];
    fetchMock.mock.resetCalls();
  });

  const getBlobClient = () => blobService.getContainerClient('models').getBlobClient('model.json');

  const sendBlob = response => {
    response.writeHead(200, { 'content-type': 'application/json', 'content-length': '13', etag: '"0x1"' });
    response.end('{"model":"a"}');
  };

  const failWithNetworkError = message =>
    fetchMock.mock.mockImplementationOnce(() => Promise.reject(new Error(message)));

  it('streams the content of a downloaded blob', async () => {
    handler = (_request, response) => sendBlob(response);

    const download = await getBlobClient().download();

    assert.equal(await text(download.readableStreamBody), '{"model":"a"}');
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('returns the response headers', async () => {
    handler = (_request, response) => sendBlob(response);

    const { etag, contentLength, contentType } = await getBlobClient().download();

    assert.deepEqual(
      { etag, contentLength, contentType },
      { etag: '"0x1"', contentLength: 13, contentType: 'application/json' },
    );
  });

  it('sends the method, URL and headers that the SDK builds', async () => {
    handler = (_request, response) => sendBlob(response);

    await getBlobClient().download(0, 0, { conditions: { ifNoneMatch: 'null' } });

    const [request] = received;
    assert.equal(request.method, 'GET');
    assert.equal(request.url, '/account/models/model.json');
    assert.equal(request.headers['if-none-match'], 'null');
    assert.ok(request.headers['x-ms-version']);
  });

  it('keeps the responses out of the HTTP cache', async () => {
    handler = (_request, response) => sendBlob(response);

    await getBlobClient().download();

    assert.equal(fetchMock.mock.calls[0].arguments[1].cache, 'no-store');
  });

  it('sends no cookies', async () => {
    handler = (_request, response) => sendBlob(response);

    await getBlobClient().download();

    assert.equal(fetchMock.mock.calls[0].arguments[1].credentials, 'omit');
  });

  it('reads a listing from the text body', async () => {
    handler = (_request, response) => {
      response.writeHead(200, { 'content-type': 'application/xml' });
      response.end(
        '<?xml version="1.0" encoding="utf-8"?><EnumerationResults><Prefix></Prefix><Delimiter>/</Delimiter>' +
          '<Blobs><BlobPrefix><Name>folder/</Name></BlobPrefix>' +
          '<Blob><Name>model.json</Name><Properties><Content-Length>13</Content-Length></Properties></Blob></Blobs>' +
          '<NextMarker /></EnumerationResults>',
      );
    };

    const page = (await blobService.getContainerClient('models').listBlobsByHierarchy('/').byPage().next()).value;

    assert.deepEqual(
      page.segment.blobPrefixes.map(({ name }) => name),
      ['folder/'],
    );
    assert.deepEqual(
      page.segment.blobItems.map(({ name }) => name),
      ['model.json'],
    );
  });

  it('rejects with the status of a failed request', async () => {
    handler = (_request, response) => {
      response.writeHead(404, { 'content-type': 'application/xml', 'x-ms-error-code': 'BlobNotFound' });
      response.end(
        '<?xml version="1.0" encoding="utf-8"?><Error><Code>BlobNotFound</Code><Message>missing</Message></Error>',
      );
    };

    await assert.rejects(getBlobClient().download(), { statusCode: 404, code: 'BlobNotFound' });
  });

  it('names the request in a network error, which net.fetch leaves out', async () => {
    failWithNetworkError('net::ERR_TUNNEL_CONNECTION_FAILED');

    await assert.rejects(getBlobClient().download(), {
      name: 'RestError',
      message:
        /^request to http:\/\/127\.0\.0\.1:\d+\/account\/models\/model\.json failed, reason: net::ERR_TUNNEL_CONNECTION_FAILED$/,
      code: 'ERR_TUNNEL_CONNECTION_FAILED',
    });
  });

  it('names the request when the connection is lost while a listing is read', async () => {
    const body = new ReadableStream({
      start: controller => controller.error(new Error('net::ERR_INCOMPLETE_CHUNKED_ENCODING')),
    });
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(new Response(body)));

    await assert.rejects(blobService.getContainerClient('models').listBlobsByHierarchy('/').byPage().next(), {
      name: 'RestError',
      message: /^request to http:.*\/account\/models\?.* failed, reason: net::ERR_INCOMPLETE_CHUNKED_ENCODING$/,
      code: 'ERR_INCOMPLETE_CHUNKED_ENCODING',
    });
  });

  it('fails at once on a network error, without the SDK retries', async () => {
    failWithNetworkError('net::ERR_NAME_NOT_RESOLVED');
    handler = (_request, response) => sendBlob(response);

    await assert.rejects(getBlobClient().download(), { code: 'ERR_NAME_NOT_RESOLVED' });
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('hides the SAS signature in a network error', async () => {
    failWithNetworkError('net::ERR_TUNNEL_CONNECTION_FAILED');
    const sasService = new BlobServiceClient(
      'http://127.0.0.1:1/account?sv=2025-01-05&sp=rl&sig=secret%2B%3D',
      undefined,
      {
        httpClient: hckFetchAzureStorageHttpClient(),
      },
    );

    await assert.rejects(sasService.getContainerClient('models').getBlobClient('model.json').download(), {
      message:
        /^request to http:\/\/127\.0\.0\.1:1\/account\/models\/model\.json\?sv=2025-01-05&sp=rl&sig=REDACTED failed/,
    });
  });

  it('stops a request when it is aborted', async () => {
    const controller = new AbortController();
    handler = () => controller.abort();

    await assert.rejects(getBlobClient().download(0, 0, { abortSignal: controller.signal }), { name: 'AbortError' });
  });
});
