import pkg from '../package.json' with { type: 'json' };

/** Version of the api package, shown in the OpenAPI document and the startup log. */
export const APP_VERSION: string = pkg.version;
