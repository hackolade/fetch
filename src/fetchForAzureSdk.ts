import type { PipelineResponse } from '@azure/core-rest-pipeline';

import { hckFetch } from './hckFetch.js';

export function fetchForAzureSdk({ url, ...init }: { url: string } & RequestInit): Promise<Response> {
  return nameRequestInNetworkError({
    url,
    operation: hckFetch(url, {
      ...init,
      // Chromium's HTTP cache would otherwise answer a listing from an earlier one
      cache: 'no-store',
      // Electron would otherwise keep the cookies of a response and send them with the next requests, unlike the SDKs
      credentials: 'omit',
    }),
  });
}

// The connection can also fail after the response has started, while its body is read
export function readTextForAzureSdk({ url, response }: { url: string; response: Response }): Promise<string> {
  return nameRequestInNetworkError({ url, operation: response.text() });
}

async function nameRequestInNetworkError<T>({ url, operation }: { url: string; operation: Promise<T> }): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    // net.fetch names only the failure, not the request; the code is not one the SDK retries on
    if (error instanceof Error && error.message.startsWith('net::')) {
      throw createRestError({ url, reason: error.message, code: error.message.replace('net::', '') });
    }
    throw error;
  }
}

// The SDK's isRestError() accepts any error named RestError, which keeps the SDK out of this library's bundles
export function createRestError({
  url,
  reason,
  ...properties
}: {
  url: string;
  reason: string;
  code?: string;
  response?: Pick<PipelineResponse, 'status' | 'headers'>;
}): Error {
  const safeUrl = new URL(url);
  // a SAS token would otherwise end up in error dialogs and logs
  if (safeUrl.searchParams.has('sig')) {
    safeUrl.searchParams.set('sig', 'REDACTED');
  }
  const error = new Error(`request to ${safeUrl.href} failed, reason: ${reason}`);
  return Object.assign(error, { name: 'RestError', ...properties });
}
