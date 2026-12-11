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
 * node-fetch over hckFetch(), for SDKs that read the body as a Node stream. Not available in the browser.
 */
export function hckFetchNodeFetch(...params: FetchParameters): Promise<HckFetchNodeFetchResponse>;

export default hckFetch;
