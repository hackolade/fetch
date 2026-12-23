import type { Blob } from 'node:buffer';
import type { Readable } from 'node:stream';

import type { HttpClient } from '@azure/core-rest-pipeline';
import type { IHttpClient } from '@azure/storage-blob';
import { FetchHttpHandler, FetchHttpHandlerOptions } from '@smithy/fetch-http-handler';

export type FetchParameters = Parameters<typeof globalThis.fetch>;

export type FetchReturnType = ReturnType<typeof globalThis.fetch>;

export function hckFetch(...params: FetchParameters): FetchReturnType;

export function hckFetchAwsSdkHttpHandler(options?: FetchHttpHandlerOptions): FetchHttpHandler;

/**
 * For the Azure SDKs built on @azure/core-rest-pipeline, such as Cosmos DB 4 and Entra ID sign-in (@azure/identity).
 */
export function hckFetchAzureCoreHttpClient(): HttpClient;

/**
 * Not available in the browser.
 */
export function hckFetchAzureStorageHttpClient(): IHttpClient;

export type NodeFetchOverHckFetchParameters = [input: FetchParameters[0], init?: RequestInit & { timeout?: number }];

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
 *
 * As in node-fetch, `timeout` (in milliseconds) does not limit a body read as a stream.
 */
export function nodeFetchOverHckFetch(...params: NodeFetchOverHckFetchParameters): Promise<HckFetchNodeFetchResponse>;

export default hckFetch;
