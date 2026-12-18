const assert = require('node:assert');
const { createServer } = require('node:http');
const { PassThrough } = require('node:stream');
const { text } = require('node:stream/consumers');
const { after, before, describe, it } = require('node:test');
const { gzipSync } = require('node:zlib');

const { nodeFetchOverHckFetch } = require('../dist/cjs/index.js');

describe('nodeFetchOverHckFetch', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createServer((request, response) => {
      if (request.url === '/empty') {
        response.writeHead(204, { 'x-method': request.method });
        response.end();
        return;
      }
      if (request.url === '/gzip') {
        const content = gzipSync('{"model":"a"}');
        response.writeHead(200, { 'content-encoding': 'gzip', 'content-length': content.length });
        response.end(content);
        return;
      }
      if (request.url === '/silent') {
        return;
      }
      if (request.url === '/slow-body') {
        response.writeHead(200);
        response.write('{"model":');
        setTimeout(() => response.end('"a"}'), 300);
        return;
      }
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"model":"a"}');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  it('is the default export of @hackolade/fetch/node-fetch', async () => {
    const { default: requiredNodeFetch } = require('@hackolade/fetch/node-fetch');
    const { default: importedNodeFetch } = await import('@hackolade/fetch/node-fetch');

    for (const nodeFetch of [requiredNodeFetch, importedNodeFetch]) {
      const response = await nodeFetch(`${baseUrl}/model`);
      assert.strictEqual(await text(response.body), '{"model":"a"}');
    }
  });

  it('returns the status, URL and headers of the response', async () => {
    const { status, statusText, url, headers } = await nodeFetchOverHckFetch(`${baseUrl}/model`);

    assert.deepEqual(
      { status, statusText, url, contentType: headers.get('content-type') },
      { status: 200, statusText: 'OK', url: `${baseUrl}/model`, contentType: 'application/json' },
    );
  });

  it('returns the body as a Node stream', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/model`);

    assert.equal(await text(response.body.pipe(new PassThrough())), '{"model":"a"}');
  });

  it('reads the body as text', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/model`);

    assert.equal(await response.text(), '{"model":"a"}');
  });

  it('reads the body as JSON', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/model`);

    assert.deepEqual(await response.json(), { model: 'a' });
  });

  it('reads the body as an ArrayBuffer', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/model`);

    assert.equal(Buffer.from(await response.arrayBuffer()).toString(), '{"model":"a"}');
  });

  it('reads the body as a Blob', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/model`);

    assert.equal(await (await response.blob()).text(), '{"model":"a"}');
  });

  it('sends the request options', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/empty`, { method: 'DELETE' });

    assert.equal(response.headers.get('x-method'), 'DELETE');
  });

  it('returns an empty body stream when the response has none', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/empty`);

    assert.equal(await text(response.body), '');
  });

  it('does not announce a compressed body, since it is already decoded', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/gzip`);

    assert.equal(response.headers.has('content-encoding'), false);
    assert.equal(response.headers.has('content-length'), false);
    assert.equal(await text(response.body), '{"model":"a"}');
  });

  it('fails when the response does not arrive within the timeout', async () => {
    await assert.rejects(nodeFetchOverHckFetch(`${baseUrl}/silent`, { timeout: 100 }), {
      message: `network timeout at: ${baseUrl}/silent`,
    });
  });

  it('fails when the body is not read within the timeout', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/slow-body`, { timeout: 100 });

    await assert.rejects(response.json(), { message: `network timeout at: ${baseUrl}/slow-body` });
  });

  it('lets a streamed body take longer than the timeout', async () => {
    const response = await nodeFetchOverHckFetch(`${baseUrl}/slow-body`, { timeout: 100 });

    assert.equal(await text(response.body), '{"model":"a"}');
  });

  it('still follows the signal of the caller', async () => {
    const signal = AbortSignal.abort(new Error('stopped by the caller'));

    await assert.rejects(nodeFetchOverHckFetch(`${baseUrl}/silent`, { signal, timeout: 100 }), {
      message: 'stopped by the caller',
    });
  });

  it('follows the signal of a Request given as input', async () => {
    const request = new Request(`${baseUrl}/silent`, { signal: AbortSignal.abort(new Error('stopped by the caller')) });

    await assert.rejects(nodeFetchOverHckFetch(request), { message: 'stopped by the caller' });
  });
});
