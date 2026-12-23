import { hckFetch } from './hckFetch.js';

export async function fetchForAzureSdk({ url, ...init }: { url: string } & RequestInit): Promise<Response> {
  try {
    // Chromium's HTTP cache would otherwise answer a listing from an earlier one
    return await hckFetch(url, { ...init, cache: 'no-store' });
  } catch (error) {
    // net.fetch names only the failure, not the request; the code is not one the SDK retries on
    if (error instanceof Error && error.message.startsWith('net::')) {
      throw createRestError({ url, reason: error.message });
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
