const assert = require('node:assert');
const { createServer } = require('node:http');
const { PassThrough } = require('node:stream');
const { text } = require('node:stream/consumers');
const { after, before, describe, it } = require('node:test');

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
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"model":"a"}');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise(resolve => server.close(resolve));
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
});
