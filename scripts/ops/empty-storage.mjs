#!/usr/bin/env node
// Empties the app's file storage for the clean start after UAT (scripts/ops/clean-start.sh, docs/ops/runbook.md).
//   node empty-storage.mjs --count     prints how many files there are, changes nothing
//   node empty-storage.mjs --delete    deletes every file
// Reads the app's own settings: STORAGE_DRIVER=local (STORAGE_LOCAL_PATH) or azure-blob (AZURE_STORAGE_CONNECTION_STRING,
// AZURE_STORAGE_CONTAINER). Azure: plain REST with Shared Key, like the app's adapter (no SDK). With blob soft delete on,
// deleted blobs stay recoverable for the retention period (30 days).
import { createHmac } from 'node:crypto';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const API_VERSION = '2021-08-06';
const mode = process.argv[2];
if (mode !== '--count' && mode !== '--delete') {
  console.error('usage: empty-storage.mjs --count | --delete');
  process.exit(2);
}

function account(connectionString) {
  const parts = new Map(
    connectionString.split(';').filter((p) => p.includes('=')).map((p) => [p.slice(0, p.indexOf('=')).trim(), p.slice(p.indexOf('=') + 1).trim()]),
  );
  const name = parts.get('AccountName');
  const key = parts.get('AccountKey');
  if (!name || !key) throw new Error('AZURE_STORAGE_CONNECTION_STRING needs AccountName and AccountKey');
  const suffix = parts.get('EndpointSuffix') ?? 'core.windows.net';
  const endpoint = (parts.get('BlobEndpoint') ?? `https://${name}.blob.${suffix}`).replace(/\/+$/, '');
  return { name, key: Buffer.from(key, 'base64'), endpoint };
}

/** Shared Key authorisation of one request (Azure Storage REST, version 2015-02-21 and later). */
function sign(acct, method, url, headers) {
  const canonicalHeaders = Object.keys(headers)
    .filter((h) => h.startsWith('x-ms-'))
    .sort()
    .map((h) => `${h}:${headers[h]}\n`)
    .join('');
  const params = [...url.searchParams.keys()].map((k) => k.toLowerCase()).sort();
  const canonicalResource =
    `/${acct.name}${url.pathname}` + params.map((k) => `\n${k}:${url.searchParams.getAll(k).join(',')}`).join('');
  const toSign = [method, '', '', '', '', '', '', '', '', '', '', '', canonicalHeaders + canonicalResource].join('\n');
  return `SharedKey ${acct.name}:${createHmac('sha256', acct.key).update(toSign, 'utf8').digest('base64')}`;
}

async function call(acct, method, url, extra = {}) {
  const headers = { 'x-ms-date': new Date().toUTCString(), 'x-ms-version': API_VERSION, ...extra };
  headers.authorization = sign(acct, method, url, headers);
  const response = await fetch(url, { method, headers });
  if (!response.ok && response.status !== 404) throw new Error(`${method} ${url.pathname}: HTTP ${response.status}`);
  return response;
}

const unescapeXml = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

async function listBlobs(acct, container) {
  const names = [];
  let marker = '';
  do {
    const url = new URL(`${acct.endpoint}/${container}`);
    url.searchParams.set('restype', 'container');
    url.searchParams.set('comp', 'list');
    url.searchParams.set('maxresults', '5000');
    if (marker) url.searchParams.set('marker', marker);
    const xml = await (await call(acct, 'GET', url)).text();
    for (const m of xml.matchAll(/<Blob>\s*<Name>([^<]*)<\/Name>/g)) names.push(unescapeXml(m[1]));
    marker = unescapeXml(/<NextMarker>([^<]*)<\/NextMarker>/.exec(xml)?.[1] ?? '');
  } while (marker);
  return names;
}

async function azure() {
  const acct = account(process.env.AZURE_STORAGE_CONNECTION_STRING ?? '');
  const container = process.env.AZURE_STORAGE_CONTAINER ?? '';
  if (!container) throw new Error('AZURE_STORAGE_CONTAINER is not set');
  const names = await listBlobs(acct, container);
  console.log(`azure-blob container "${container}": ${names.length} file(s)`);
  if (mode === '--count') return;
  for (const name of names) {
    const path = name.split('/').map(encodeURIComponent).join('/');
    await call(acct, 'DELETE', new URL(`${acct.endpoint}/${container}/${path}`), { 'x-ms-delete-snapshots': 'include' });
  }
  console.log(`deleted ${names.length} file(s) (soft delete keeps them recoverable for the retention period)`);
}

async function local() {
  const root = process.env.STORAGE_LOCAL_PATH ?? '';
  if (!root.startsWith('/')) throw new Error('STORAGE_LOCAL_PATH must be an absolute path');
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = entries.filter((e) => e.isFile()).length;
  console.log(`local storage ${root}: ${files} file(s)`);
  if (mode === '--count') return;
  for (const entry of await readdir(root)) await rm(join(root, entry), { recursive: true, force: true });
  console.log(`deleted ${files} file(s)`);
}

(process.env.STORAGE_DRIVER === 'azure-blob' ? azure() : local()).catch((error) => {
  console.error(`[empty-storage] ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
