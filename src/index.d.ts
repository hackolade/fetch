import type { Blob } from 'node:buffer';
import type { Readable } from 'node:stream';

import type { IHttpClient } from '@azure/storage-blob';
import { FetchHttpHandler, FetchHttpHandlerOptions } from '@smithy/fetch-http-handler';

export type FetchParameters = Parameters<typeof globalThis.fetch>;

export type FetchReturnType = ReturnType<typeof globalThis.fetch>;

export function hckFetch(...params: FetchParameters): FetchReturnType;

export function hckFetchAwsSdkHttpHandler(options?: FetchHttpHandlerOptions): FetchHttpHandler;

/**
 * Not available in the browser.
 */
export function hckFetchAzureStorageHttpClient(): IHttpClient;

export type HckFetchNodeFetchResponse = Pick<Response, 'status' | 'statusText' | 'url' | 'headers'> & {
  body: Readable;
  text(): Promise<string>;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
  blob(): Promise<Blob>;
};

/**
 * A node-fetch–compatible hckFetch(), for HTTP clients built on node-fetch that read the body as a Node stream, such as
 * gaxios and teeny-request (used by the Google Cloud Storage SDK). Not available in the browser.
 */
export function nodeFetchOverHckFetch(...params: FetchParameters): Promise<HckFetchNodeFetchResponse>;

export default hckFetch;
