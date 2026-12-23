import { hckFetch } from './hckFetch.js';

export * from './hckFetch.js';

export * from './hckFetchAwsSdkHttpHandler.js';

export * from './hckFetchAzureCoreHttpClient.js';

export * from './hckFetchAzureStorageHttpClient.js';

export * from './nodeFetchOverHckFetch.js';

/**
 * The default export aims at making this library a drop-in replacement for node-fetch, for code that reads the body with
 * text(), json() and the like. Code that reads it as a Node stream, such as gaxios and teeny-request, needs
 * @hackolade/fetch/node-fetch.
 */
export default hckFetch;
