import type { HttpClient, HttpHeaders, PipelineRequest, PipelineResponse } from '@azure/core-rest-pipeline';

import { fetchForAzureSdk, readTextForAzureSdk } from './fetchForAzureSdk.js';

/**
 * The Azure SDKs built on @azure/core-rest-pipeline accept a custom HTTP client through their `httpClient` option.
 * This factory creates one that sends the requests with the Electron-aware hckFetch() instead of the SDK's own client.
 */
export function hckFetchAzureCoreHttpClient(): HttpClient {
  return {
    async sendRequest(request: PipelineRequest): Promise<PipelineResponse> {
      const response = await fetchForAzureSdk({
        url: request.url,
        method: request.method,
        headers: request.headers.toJSON({ preserveCase: true }),
        body: request.body as BodyInit,
        signal: request.abortSignal as AbortSignal,
      });

      return {
        request,
        status: response.status,
        headers: toHttpHeaders(response.headers),
        bodyAsText: await readTextForAzureSdk({ url: request.url, response }),
      };
    },
  };
}

// Importing createHttpHeaders() would put the SDK in this library's bundles
function toHttpHeaders(responseHeaders: Headers): HttpHeaders {
  // The headers of a response are read-only, and the SDK's interface has set() and delete()
  const headers = new Headers(responseHeaders);
  return {
    get: name => headers.get(name) ?? undefined,
    has: name => headers.has(name),
    set: (name, value) => headers.set(name, String(value)),
    delete: name => headers.delete(name),
    toJSON: () => Object.fromEntries(headers),
    [Symbol.iterator]: () => headers.entries(),
  };
}
