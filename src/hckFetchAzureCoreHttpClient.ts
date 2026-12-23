import type { HttpClient, HttpHeaders, PipelineRequest, PipelineResponse } from '@azure/core-rest-pipeline';

import { createRestError, fetchForAzureSdk, readTextForAzureSdk } from './fetchForAzureSdk.js';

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

      const { status } = response;
      const headers = toHttpHeaders(response.headers);
      const bodyAsText = await readTextForAzureSdk({ url: request.url, response });

      // Such as the block page of a company proxy, which the SDKs would fail to parse as JSON
      if (headers.get('content-type')?.startsWith('text/html')) {
        throw createRestError({
          url: request.url,
          reason: `the server or a proxy answered with a web page (status ${status})`,
          // The SDK pipeline reads it to decide on a retry; without the request, whose credentials could end up in logs
          response: { status, headers },
        });
      }

      return { request, status, headers, bodyAsText };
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
