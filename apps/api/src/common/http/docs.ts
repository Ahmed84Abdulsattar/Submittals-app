import { buildOpenApi } from '@innovo/contracts';
import type { Express, Request, Response } from 'express';
import express from 'express';
import swaggerUiDist from 'swagger-ui-dist';

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Innovo Submittals API</title>
<link rel="stylesheet" href="/api/docs/assets/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="/api/docs/assets/swagger-ui-bundle.js"></script>
<script src="/api/docs/init.js"></script></body></html>`;

const INIT = `window.ui = SwaggerUIBundle({ url: '/api/docs/openapi.json', dom_id: '#ui', persistAuthorization: false });`;

/**
 * Swagger UI at /api/docs with the OpenAPI document generated from `packages/contracts`. Assets come from the
 * installed `swagger-ui-dist` package (no CDN: the server may have no internet). The page uses no inline script so the
 * strict Content-Security-Policy of the API only needs `script-src 'self'` here.
 */
export function mountDocs(app: Express, version: string): void {
  const document = buildOpenApi(version);
  app.get('/api/docs', (_request: Request, response: Response) => {
    response.setHeader(
      'content-security-policy',
      "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
    );
    response.type('html').send(PAGE);
  });
  app.get('/api/docs/init.js', (_request: Request, response: Response) => {
    response.type('js').send(INIT);
  });
  app.get('/api/docs/openapi.json', (_request: Request, response: Response) => {
    response.json(document);
  });
  app.use('/api/docs/assets', express.static(swaggerUiDist.getAbsoluteFSPath(), { index: false }));
}
