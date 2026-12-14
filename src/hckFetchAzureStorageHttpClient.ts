import type { ReadableStream } from 'node:stream/web';

import type { HttpHeaders, HttpOperationResponse, IHttpClient, WebResource } from '@azure/storage-blob';

import { hckFetch } from './hckFetch.js';

/**
 * The Azure Blob Storage and Data Lake SDKs accept a custom HTTP client through their `httpClient` option.
 * This factory creates one that sends the requests with the Electron-aware hckFetch() instead of the SDK's own client.
 */
export function hckFetchAzureStorageHttpClient(): IHttpClient {
  if (BROWSER_BUILD) {
    throw new Error('hckFetchAzureStorageHttpClient() is not available in the browser');
  } else {
    return {
      async sendRequest(request: WebResource): Promise<HttpOperationResponse> {
        const response = await fetchResponse(request);
        const headers = getHeaders({ request, response });

        if (request.streamResponseStatusCodes?.has(response.status)) {
          const { Readable } = await import('node:stream');
          return {
            request,
            status: response.status,
            headers,
            readableStreamBody: Readable.fromWeb(response.body as ReadableStream),
          };
        }

        return { request, status: response.status, headers, bodyAsText: await response.text() };
      },
    };
  }
}

async function fetchResponse(request: WebResource): Promise<Response> {
  try {
    return await hckFetch(request.url, {
      method: request.method,
      headers: request.headers.toJson({ preserveCase: true }),
      body: request.body as BodyInit,
      signal: request.abortSignal as AbortSignal,
      // Chromium's HTTP cache would otherwise answer a listing from an earlier one
      cache: 'no-store',
    });
  } catch (error) {
    // net.fetch names only the failure, not the request; the code is not one the SDK retries on
    if (error instanceof Error && error.message.startsWith('net::')) {
      throw createRestError({ url: request.url, reason: error.message });
    }
    throw error;
  }
}

// The SDK's isRestError() accepts any error named RestError, which keeps the SDK out of this library's bundles
function createRestError({ url, reason }: { url: string; reason: string }): Error {
  const safeUrl = new URL(url);
  // a SAS token would otherwise end up in error dialogs and logs
  if (safeUrl.searchParams.has('sig')) {
    safeUrl.searchParams.set('sig', 'REDACTED');
  }
  const error = new Error(`request to ${safeUrl.href} failed, reason: ${reason}`);
  return Object.assign(error, { name: 'RestError', code: reason.replace('net::', '') });
}

// The SDK needs its own headers class, which it exports as a type only: clone the request's headers to get an instance, empty it, then fill it with the response's
function getHeaders({ request, response }: { request: WebResource; response: Response }): HttpHeaders {
  const headers = request.headers.clone();
  headers.headerNames().forEach(name => headers.remove(name));
  response.headers.forEach((value, name) => headers.set(name, value));
  return headers;
}
