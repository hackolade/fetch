import type { Blob } from 'node:buffer';
import type { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';

import { type FetchParameters, hckFetch } from './hckFetch.js';

export type NodeFetchOverHckFetchParameters = [input: FetchParameters[0], init?: RequestInit & { timeout?: number }];

export type HckFetchNodeFetchResponse = Pick<Response, 'status' | 'statusText' | 'url' | 'headers'> & {
  body: Readable;
  text(): Promise<string>;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
  blob(): Promise<Blob>;
};

/**
 * fetch() returns a decoded body but keeps the headers of the encoded one, which makes the Google Cloud Storage SDK
 * decompress it a second time.
 */
function getDecodedBodyHeaders(headers: Headers): Headers {
  const decodedBodyHeaders = new Headers(headers);
  if (decodedBodyHeaders.has('content-encoding')) {
    decodedBodyHeaders.delete('content-encoding');
    decodedBodyHeaders.delete('content-length');
  }
  return decodedBodyHeaders;
}

/**
 * A node-fetch–compatible hckFetch(), for HTTP clients built on node-fetch, such as gaxios and teeny-request (used by the
 * Google Cloud Storage SDK). They read the body as a Node stream, while hckFetch() returns a web stream. The body can only
 * be read once, so text(), json(), arrayBuffer() and blob() read that same Node stream.
 *
 * As in node-fetch, `timeout` limits the wait for the response, then the reading of the body by text(), json() and the
 * like, but not a body read as a stream: a large download may take longer.
 */
export async function nodeFetchOverHckFetch(
  ...[input, { timeout, ...init } = {}]: NodeFetchOverHckFetchParameters
): Promise<HckFetchNodeFetchResponse> {
  if (BROWSER_BUILD) {
    throw new Error('nodeFetchOverHckFetch() is not available in the browser');
  } else {
    const [{ Readable }, consumers] = await Promise.all([import('node:stream'), import('node:stream/consumers')]);
    const url = input instanceof Request ? input.url : String(input);
    const timeoutController = new AbortController();
    const callerSignal = init.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeoutController.signal]) : timeoutController.signal;

    const withTimeout = async <T>(operation: Promise<T>): Promise<T> => {
      if (!timeout) {
        return operation;
      }
      const timer = setTimeout(() => timeoutController.abort(), timeout);
      try {
        return await operation;
      } catch (error) {
        throw timeoutController.signal.aborted ? new Error(`network timeout at: ${url}`, { cause: error }) : error;
      } finally {
        clearTimeout(timer);
      }
    };

    const response = await withTimeout(hckFetch(input, { ...init, signal }));
    // teeny-request adds its fields to the body object, so a response without a body still needs one
    const body = response.body ? Readable.fromWeb(response.body as ReadableStream) : Readable.from([]);

    return {
      status: response.status,
      statusText: response.statusText,
      url: response.url,
      headers: getDecodedBodyHeaders(response.headers),
      body,
      text: () => withTimeout(consumers.text(body)),
      json: () => withTimeout(consumers.json(body)),
      arrayBuffer: () => withTimeout(consumers.arrayBuffer(body)),
      blob: () => withTimeout(consumers.blob(body)),
    };
  }
}
