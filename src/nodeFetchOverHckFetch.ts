import type { Blob } from 'node:buffer';
import type { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';

import { type FetchParameters, hckFetch } from './hckFetch.js';

export type HckFetchNodeFetchResponse = Pick<Response, 'status' | 'statusText' | 'url' | 'headers'> & {
  body: Readable;
  text(): Promise<string>;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
  blob(): Promise<Blob>;
};

/**
 * A node-fetch–compatible hckFetch(), for HTTP clients built on node-fetch, such as gaxios and teeny-request (used by the
 * Google Cloud Storage SDK). They read the body as a Node stream, while hckFetch() returns a web stream. The body can only
 * be read once, so text(), json(), arrayBuffer() and blob() read that same Node stream.
 */
export async function nodeFetchOverHckFetch(...params: FetchParameters): Promise<HckFetchNodeFetchResponse> {
  if (BROWSER_BUILD) {
    throw new Error('nodeFetchOverHckFetch() is not available in the browser');
  } else {
    const [{ Readable }, consumers] = await Promise.all([import('node:stream'), import('node:stream/consumers')]);
    const response = await hckFetch(...params);
    // teeny-request adds its fields to the body object, so a response without a body still needs one
    const body = response.body ? Readable.fromWeb(response.body as ReadableStream) : Readable.from([]);

    return {
      status: response.status,
      statusText: response.statusText,
      url: response.url,
      headers: response.headers,
      body,
      text: () => consumers.text(body),
      json: () => consumers.json(body),
      arrayBuffer: () => consumers.arrayBuffer(body),
      blob: () => consumers.blob(body),
    };
  }
}
