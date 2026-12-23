const assert = require('node:assert');
const { createServer } = require('node:http');
const { after, before, beforeEach, describe, it, mock } = require('node:test');
const { inspect } = require('node:util');

const { createHttpHeaders, createPipelineFromOptions, createPipelineRequest } = require('@azure/core-rest-pipeline');
const { CosmosClient } = require('@azure/cosmos');

const { hckFetchAzureCoreHttpClient } = require('../dist/cjs/index.js');

describe('hckFetchAzureCoreHttpClient', () => {
  // Outside Electron, hckFetch() calls the global fetch()
  const fetchMock = mock.method(globalThis, 'fetch');
  let server;
  let endpoint;
  let received;
  let handler;

  before(async () => {
    server = createServer(async (request, response) => {
      const body = (await request.toArray()).join('');
      // The SDK reads the account before its first request, to know the regions
      if (request.url === '/') {
        sendJson(response, { body: { writableLocations: [], readableLocations: [] } });
        return;
      }
      received.push({ method: request.method, url: request.url, headers: request.headers, body });
      handler(request, response);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    endpoint = `http://127.0.0.1:${server.address().port}/`;
  });

  after(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  beforeEach(() => {
    received = [];
    fetchMock.mock.resetCalls();
  });

  const sendJson = (response, { status = 200, headers = {}, body }) => {
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(JSON.stringify(body));
  };

  const sendWebPage = (response, { status }) => {
    response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
    response.end('<html><body>Access denied</body></html>');
  };

  const getFetchCalls = path => fetchMock.mock.calls.filter(call => call.arguments[0] === `${endpoint}${path}`);

  const createClient = options =>
    new CosmosClient({
      endpoint,
      key: Buffer.from('key').toString('base64'),
      httpClient: hckFetchAzureCoreHttpClient(),
      ...options,
    });

  it('lists databases through hckFetch()', async () => {
    handler = (_request, response) => sendJson(response, { body: { Databases: [{ id: 'sales' }], _count: 1 } });

    const { resources } = await createClient().databases.readAll().fetchAll();

    assert.deepEqual(resources, [{ id: 'sales' }]);
    assert.deepEqual(
      received.map(({ method, url }) => `${method} ${url}`),
      ['GET /dbs'],
    );
    assert.equal(getFetchCalls('dbs').length, 1);
  });

  it('sends the method, headers and body that the SDK builds', async () => {
    handler = (_request, response) => sendJson(response, { status: 201, body: { id: 'sales' } });

    await createClient().databases.create({ id: 'sales' });

    const [{ method, url, headers, body }] = received;
    assert.deepEqual({ method, url, body: JSON.parse(body) }, { method: 'POST', url: '/dbs', body: { id: 'sales' } });
    assert.equal(headers['content-type'], 'application/json');
    assert.match(headers.authorization, /^type%3Dmaster/);
  });

  it('follows the continuation header from page to page', async () => {
    const pages = [
      { headers: { 'x-ms-continuation': 'page-2' }, body: { Databases: [{ id: 'sales' }], _count: 1 } },
      { body: { Databases: [{ id: 'stock' }], _count: 1 } },
    ];
    handler = (_request, response) => sendJson(response, pages[received.length - 1]);

    const { resources } = await createClient().databases.readAll().fetchAll();

    assert.deepEqual(resources, [{ id: 'sales' }, { id: 'stock' }]);
    assert.equal(received[1].headers['x-ms-continuation'], 'page-2');
  });

  it('accepts a response without a body', async () => {
    handler = (_request, response) => response.writeHead(204).end();

    const { statusCode } = await createClient().database('sales').delete();

    assert.equal(statusCode, 204);
  });

  it('keeps the responses out of the HTTP cache', async () => {
    handler = (_request, response) => sendJson(response, { body: { id: 'sales' } });

    await createClient().database('sales').read();

    assert.equal(getFetchCalls('dbs/sales')[0].arguments[1].cache, 'no-store');
  });

  it('sends no cookies', async () => {
    handler = (_request, response) => sendJson(response, { body: { id: 'sales' } });

    await createClient().database('sales').read();

    assert.equal(getFetchCalls('dbs/sales')[0].arguments[1].credentials, 'omit');
  });

  it('rejects with the status and message of a failed request', async () => {
    handler = (_request, response) =>
      sendJson(response, { status: 401, body: { code: 'Unauthorized', message: 'The key is not valid' } });

    await assert.rejects(createClient().databases.readAll().fetchAll(), { code: 401, message: 'The key is not valid' });
  });

  it('names the request in a network error, without the SDK retries', async () => {
    fetchMock.mock.mockImplementationOnce(() => Promise.reject(new Error('net::ERR_CERT_AUTHORITY_INVALID')));

    await assert.rejects(createClient().databases.readAll().fetchAll(), {
      name: 'RestError',
      message: `request to ${endpoint} failed, reason: net::ERR_CERT_AUTHORITY_INVALID`,
      code: 'ERR_CERT_AUTHORITY_INVALID',
    });
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('names the request when the connection is lost while the body is read', async () => {
    const body = new ReadableStream({
      start: controller => controller.error(new Error('net::ERR_INCOMPLETE_CHUNKED_ENCODING')),
    });
    fetchMock.mock.mockImplementationOnce(() => Promise.resolve(new Response(body)));

    await assert.rejects(createClient().databases.readAll().fetchAll(), {
      name: 'RestError',
      message: `request to ${endpoint} failed, reason: net::ERR_INCOMPLETE_CHUNKED_ENCODING`,
      code: 'ERR_INCOMPLETE_CHUNKED_ENCODING',
    });
  });

  [200, 403].forEach(status => {
    it(`names the request and the status when a proxy answers ${status} with a web page`, async () => {
      handler = (_request, response) => sendWebPage(response, { status });

      await assert.rejects(createClient().databases.readAll().fetchAll(), error => {
        assert.equal(error.name, 'RestError');
        assert.equal(
          error.message,
          `request to ${endpoint}dbs failed, reason: the server or a proxy answered with a web page (status ${status})`,
        );
        assert.doesNotMatch(inspect(error, { depth: null }), /type%3Dmaster/);
        return true;
      });
      assert.equal(received.length, 1);
    });
  });

  it('lets the SDK pipeline send a request again when the server is unavailable and answers with a web page', async () => {
    handler = (_request, response) =>
      received.length === 1 ? sendWebPage(response, { status: 503 }) : sendJson(response, { body: {} });

    const { status } = await createPipelineFromOptions({ retryOptions: { retryDelayInMs: 1 } }).sendRequest(
      hckFetchAzureCoreHttpClient(),
      createPipelineRequest({ url: `${endpoint}token`, allowInsecureConnection: true }),
    );

    assert.equal(status, 200);
    assert.equal(received.length, 2);
  });

  // Entra ID sign-in sends its requests through this pipeline; Cosmos DB with an account key does not
  it('lets the SDK pipeline send a form again after the delay that the server asks for', async () => {
    const answers = [
      { status: 429, headers: { 'retry-after-ms': '1' }, body: {} },
      { body: { access_token: 'token' } },
    ];
    handler = (_request, response) => sendJson(response, answers[received.length - 1]);

    const { status, bodyAsText } = await createPipelineFromOptions({}).sendRequest(
      hckFetchAzureCoreHttpClient(),
      createPipelineRequest({
        url: `${endpoint}token`,
        method: 'POST',
        headers: createHttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
        body: 'grant_type=password',
      }),
    );

    assert.deepEqual({ status, body: JSON.parse(bodyAsText) }, { status: 200, body: { access_token: 'token' } });
    assert.deepEqual(
      received.map(({ headers, body }) => `${headers['content-type']} ${body}`),
      Array(2).fill('application/x-www-form-urlencoded grant_type=password'),
    );
  });

  describe('stops the request and its connection', () => {
    const sendNothing = () => {};
    const sendHalfTheBody = response => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.write('{"Databases":');
    };

    [
      ['before the response', sendNothing],
      ['while the body is read', sendHalfTheBody],
    ].forEach(([moment, respond]) => {
      it(`when it is cancelled ${moment}`, async () => {
        const controller = new AbortController();
        const closed = new Promise(resolve => {
          handler = (_request, response) => {
            response.on('close', resolve);
            respond(response);
            setTimeout(() => controller.abort(), 50);
          };
        });

        await assert.rejects(createClient().databases.readAll({ abortSignal: controller.signal }).fetchAll(), {
          name: 'AbortError',
        });
        await closed;
      });

      it(`when it times out ${moment}`, async () => {
        const closed = new Promise(resolve => {
          handler = (_request, response) => {
            response.on('close', resolve);
            respond(response);
          };
        });
        // The SDK does not try a creation again after a timeout
        const client = createClient({ connectionPolicy: { requestTimeout: 100 } });

        await assert.rejects(client.databases.create({ id: 'sales' }), {
          name: 'TimeoutError',
          message: 'Timeout Error! Request took more than 100 ms',
        });
        await closed;
      });
    });
  });
});
