import type { ReadableStream } from 'node:stream/web';

import type { HttpHeaders, HttpOperationResponse, IHttpClient, WebResource } from '@azure/storage-blob';

import { fetchForAzureSdk, readTextForAzureSdk } from './fetchForAzureSdk.js';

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
        const response = await fetchForAzureSdk({
          url: request.url,
          method: request.method,
          headers: request.headers.toJson({ preserveCase: true }),
          body: request.body as BodyInit,
          signal: request.abortSignal as AbortSignal,
        });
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

        return {
          request,
          status: response.status,
          headers,
          bodyAsText: await readTextForAzureSdk({ url: request.url, response }),
        };
      },
    };
  }
}

// The SDK needs its own headers class, which it exports as a type only: clone the request's headers to get an instance, empty it, then fill it with the response's
function getHeaders({ request, response }: { request: WebResource; response: Response }): HttpHeaders {
  const headers = request.headers.clone();
  headers.headerNames().forEach(name => headers.remove(name));
  response.headers.forEach((value, name) => headers.set(name, value));
  return headers;
}
