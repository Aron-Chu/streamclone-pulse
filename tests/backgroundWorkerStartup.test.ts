import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { build, loadConfigFromFile } from 'vite'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllEnvs())

let builtChunks: Record<string, string> = {}

beforeAll(async () => {
  vi.stubEnv('EXTENSION_TARGET', 'cws')
  const root = resolve(import.meta.dirname, '..')
  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, resolve(root, 'vite.config.ts'))
  if (!loaded) throw new Error('Missing extension Vite configuration')
  const config = loaded.config
  const output = await build({
    ...config,
    root,
    configFile: false,
    logLevel: 'silent',
    // Keep the production entry/chunk layout; omit only dist/ copying and
    // nested content/card builds, since this test executes the worker graph.
    plugins: config.plugins?.flat(Infinity).filter(plugin => plugin && typeof plugin === 'object' && 'name' in plugin && plugin.name !== 'streamclone-pulse-extension'),
    build: { ...config.build, write: false, emptyOutDir: false },
  })
  const outputs = Array.isArray(output) ? output : [output]
  const chunks: Record<string, string> = {}
  for (const result of outputs) {
    if (!('output' in result)) throw new Error('Unexpected watch build')
    for (const chunk of result.output) if (chunk.type === 'chunk') chunks[chunk.fileName] = chunk.code
  }
  builtChunks = chunks
  vi.unstubAllEnvs()
}, 30_000)

// Execute Vite's emitted module graph, not TypeScript under Vitest's import
// transform: only the build adds the DOM-dependent dynamic-import preloader.
// A separate Node VM also keeps window/document absent and forbids import(),
// matching the Chromium extension worker's module-loading restrictions.
const executeWorker = String.raw`
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const chunks = JSON.parse(fs.readFileSync(0, 'utf8'));
const trace = [];
const errors = [];
const installed = [];
const messageListeners = [];
const storage = { sync: { watchlist: ['testchannel'] }, local: {}, session: {} };
const idbRecords = new Map();
const indexedDB = {
  open() {
    const req = {};
    const db = {
      createObjectStore() {},
      close() {},
      transaction() {
        const tx = {};
        const store = {
          get(k) {
            const r = { result: idbRecords.get(k) };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
          put(v, k) {
            idbRecords.set(k, structuredClone(v));
            const r = { result: undefined };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
          delete(k) {
            idbRecords.delete(k);
            const r = { result: undefined };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
        };
        tx.objectStore = () => store;
        return tx;
      },
    };
    req.result = db;
    queueMicrotask(() => req.onsuccess && req.onsuccess());
    return req;
  },
};
const event = () => ({ addListener() {} });
const area = name => ({
  async get(keys) {
    if (name === 'sync' && keys === 'watchlist') trace.push('read-watchlist');
    const bag = storage[name];
    if (typeof keys === 'string') return { [keys]: bag[keys] };
    if (Array.isArray(keys)) return Object.fromEntries(keys.map(key => [key, bag[key]]));
    return { ...keys, ...bag };
  },
  async set(values) {
    Object.assign(storage[name], values);
    if (name === 'local' && 'protectSyncState' in values) trace.push('write-protect-state');
  },
  async remove(key) { delete storage[name][key]; },
  async setAccessLevel(level) { trace.push({ [name]: level }); },
});
const chrome = {
  runtime: {
    id: 'test-extension',
    getURL: file => 'chrome-extension://test-extension/' + file,
    onMessage: { addListener(listener) { messageListeners.push(listener); } }, onStartup: event(),
    onInstalled: { addListener(listener) { installed.push(listener); } },
    async sendMessage() {},
  },
  tabs: { onUpdated: event() },
  storage: { sync: area('sync'), local: area('local'), session: area('session'), onChanged: event() },
};
const context = vm.createContext({
  chrome, indexedDB, URL, AbortController, Event, EventTarget, TextEncoder, TextDecoder,
  console, setTimeout, clearTimeout, queueMicrotask, structuredClone,
  crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000001' },
  location: { href: 'chrome-extension://test-extension/background/service-worker.js' },
  self: new EventTarget(),
  fetch() { throw new Error('The startup test must not send HTTP requests'); },
});
const modules = new Map();
function moduleFor(file) {
  if (!modules.has(file)) {
    if (!(file in chunks)) throw new Error('Missing emitted module: ' + file);
    modules.set(file, new vm.SourceTextModule(chunks[file], {
      context, identifier: file,
      importModuleDynamically() {
        throw new Error('Dynamic import is unavailable in a Chromium extension service worker');
      },
    }));
  }
  return modules.get(file);
}
process.on('unhandledRejection', error => errors.push(String(error)));
const worker = moduleFor('background/service-worker.js');
await worker.link((specifier, importer) => moduleFor(path.posix.join(path.posix.dirname(importer.identifier), specifier)));
await worker.evaluate();
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(setImmediate); };
await settle();
const startupTrace = [...trace];
if (installed.length !== 1) throw new Error('Missing onInstalled listener');
const installTraces = {};
for (const reason of ['install', 'update']) {
  trace.length = 0;
  installed[0]({ reason });
  await settle();
  installTraces[reason] = [...trace];
}
const send = (message, sender) => new Promise(resolve => messageListeners[0](message, sender, resolve));
const consentKey = 'pulse-analytics-consent-v1';
storage.local[consentKey] = { schemaVersion: 2, granted: true, updatedAt: 1 };
const twitch = { id: 'test-extension', frameId: 0, tab: { url: 'https://www.twitch.tv/testchannel' } };
const options = { id: 'test-extension', url: 'chrome-extension://test-extension/options/index.html' };
const twitchWithdrawal = await send({ type: 'SET_ANALYTICS_CONSENT', granted: false }, twitch);
const afterTwitch = storage.local[consentKey];
const optionsWithdrawal = await send({ type: 'SET_ANALYTICS_CONSENT', granted: false }, options);
const afterOptions = storage.local[consentKey] ?? null;
const untickedGrant = await send({ type: 'SET_ANALYTICS_CONSENT', granted: true }, options);
const afterUntickedGrant = storage.local[consentKey] ?? null;
console.log(JSON.stringify({ startupTrace, installTraces, errors, local: storage.local, twitchWithdrawal, afterTwitch, optionsWithdrawal, afterOptions, untickedGrant, afterUntickedGrant }));
`

it('the built worker starts without import(), syncs the watchlist on install and update, and leaves storage access levels alone', async () => {
  expect(builtChunks['background/service-worker.js']).not.toMatch(/\bimport\(/)
  const execution = spawnSync(process.execPath, ['--experimental-vm-modules', '--input-type=module', '-e', executeWorker], {
    input: JSON.stringify(builtChunks), encoding: 'utf8', timeout: 10_000,
  })
  expect(execution.status, execution.stderr).toBe(0)
  const observed = JSON.parse(execution.stdout.trim())
  expect(observed.errors).toEqual([])
  // Content scripts keep reading storage.local in 0.2.2, so no area is locked.
  expect(observed.startupTrace).toEqual([])
  // Install performs the one-time legacy watchlist migration from storage.sync;
  // update reuses the trusted IndexedDB record without re-reading storage.sync.
  expect(observed.installTraces.install).toEqual(['read-watchlist', 'write-protect-state'])
  expect(observed.installTraces.update).toEqual(['write-protect-state'])
  expect(observed.local.protectSyncState.channels.testchannel.state).toBe('unauthorized')
  expect(observed.twitchWithdrawal).toEqual({ error: 'unauthorized_sender' })
  expect(observed.afterTwitch.granted).toBe(true)
  expect(observed.optionsWithdrawal).toEqual({ ok: true })
  expect(observed.afterOptions).toBeNull()
  // A grant needs a ticket the Settings page prepared first.
  expect(observed.untickedGrant).toEqual({ ok: false, error: 'analytics_consent_superseded' })
  expect(observed.afterUntickedGrant).toBeNull()
}, 30_000)

const executeWatchlistAuth = String.raw`
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const chunks = JSON.parse(fs.readFileSync(0, 'utf8'));
const errors = [];
const fetchCalls = [];
const storage = { sync: { watchlist: ['savedchan'] }, local: {}, session: {} };
const idbRecords = new Map([[
  'deviceCredential:https://api.streampulse.stream',
  {
    token: 'spdev_' + 'a'.repeat(64),
    principalId: 'b'.repeat(64),
    deviceId: 'dev_' + 'c'.repeat(32),
    expiresAt: '2099-01-01T00:00:00.000Z',
    principalKind: 'device',
  },
]]);
let serverWatchlist = ['savedchan'];
let failMutations = false;

const createIndexedDB = () => ({
  open() {
    const req = {};
    const db = {
      createObjectStore() {},
      close() {},
      transaction() {
        const tx = {};
        const store = {
          get(k) {
            const val = idbRecords.get(k);
            const r = { result: val === undefined ? undefined : structuredClone(val) };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
          put(v, k) {
            idbRecords.set(k, structuredClone(v));
            const r = { result: undefined };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
          delete(k) {
            idbRecords.delete(k);
            const r = { result: undefined };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
        };
        tx.objectStore = () => store;
        return tx;
      },
    };
    req.result = db;
    queueMicrotask(() => req.onsuccess && req.onsuccess());
    return req;
  },
});

const settle = async () => { for (let i = 0; i < 16; i++) await new Promise(setImmediate); };
process.on('unhandledRejection', error => errors.push(String(error)));

async function bootWorker() {
  const messageListeners = [];
  const startupListeners = [];
  const installedListeners = [];
  const storageChangedListeners = [];
  const event = () => ({ addListener() {} });
  const area = name => ({
    async get(keys) {
      const bag = storage[name];
      if (typeof keys === 'string') return { [keys]: bag[keys] };
      if (Array.isArray(keys)) return Object.fromEntries(keys.map(key => [key, bag[key]]));
      return { ...keys, ...bag };
    },
    async set(values) {
      const changes = {};
      for (const [k, v] of Object.entries(values)) {
        changes[k] = { oldValue: storage[name][k], newValue: v };
        storage[name][k] = structuredClone(v);
      }
      for (const listener of storageChangedListeners) listener(changes, name);
    },
    async remove(key) { delete storage[name][key]; },
  });
  const chrome = {
    runtime: {
      id: 'test-extension',
      getURL: file => 'chrome-extension://test-extension/' + file,
      onMessage: { addListener(listener) { messageListeners.push(listener); } },
      onStartup: { addListener(listener) { startupListeners.push(listener); } },
      onInstalled: { addListener(listener) { installedListeners.push(listener); } },
      async sendMessage() {},
    },
    tabs: { onUpdated: event() },
    storage: {
      sync: area('sync'),
      local: area('local'),
      session: area('session'),
      onChanged: { addListener(listener) { storageChangedListeners.push(listener); } },
    },
  };
  const context = vm.createContext({
    chrome, indexedDB: createIndexedDB(), URL, Headers, Response, AbortController, Event, EventTarget, TextEncoder, TextDecoder,
    console, setTimeout, clearTimeout, queueMicrotask, structuredClone,
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000001' },
    location: { href: 'chrome-extension://test-extension/background/service-worker.js' },
    self: new EventTarget(),
    async fetch(url, init = {}) {
      const method = (init.method || 'GET').toUpperCase();
      const body = typeof init.body === 'string' ? init.body : undefined;
      fetchCalls.push({ method, url: String(url), body });
      if (String(url).endsWith('/v1/pulse/watchlist') && method === 'GET') {
        const items = serverWatchlist.map(login => ({ login, alwaysTrack: true }));
        return new Response(JSON.stringify({ items }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (String(url).endsWith('/v1/pulse/watchlist') && method === 'POST') {
        if (failMutations) return new Response('unavailable', { status: 503 });
        const parsed = JSON.parse(body || '{}');
        if (parsed.login && !serverWatchlist.includes(parsed.login)) serverWatchlist.push(parsed.login);
        serverWatchlist.sort();
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (String(url).includes('/v1/pulse/watchlist/') && method === 'DELETE') {
        if (failMutations) return new Response('unavailable', { status: 503 });
        const login = decodeURIComponent(String(url).split('/v1/pulse/watchlist/')[1]);
        serverWatchlist = serverWatchlist.filter(item => item !== login);
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      throw new Error('Unexpected fetch: ' + method + ' ' + url);
    },
  });
  const modules = new Map();
  function moduleFor(file) {
    if (!modules.has(file)) {
      modules.set(file, new vm.SourceTextModule(chunks[file], {
        context, identifier: file,
        importModuleDynamically() { throw new Error('Dynamic import unavailable'); },
      }));
    }
    return modules.get(file);
  }
  const worker = moduleFor('background/service-worker.js');
  await worker.link((specifier, importer) => moduleFor(path.posix.join(path.posix.dirname(importer.identifier), specifier)));
  await worker.evaluate();
  await settle();
  return {
    chrome,
    send: (message, sender) => new Promise(resolve => messageListeners[0](message, sender, resolve)),
    fireInstalled: async reason => { installedListeners[0]({ reason }); await settle(); },
    fireStartup: async () => { startupListeners[0](); await settle(); },
  };
}

const twitch = { id: 'test-extension', frameId: 0, tab: { url: 'https://www.twitch.tv/savedchan' } };
const options = { id: 'test-extension', url: 'chrome-extension://test-extension/options/index.html' };

// Boot 1: Existing user upgrades with savedchan in storage.sync -> migrated once into private IndexedDB.
const boot1 = await bootWorker();
await boot1.fireInstalled('update');
const listAfterUpgrade = await boot1.send({ type: 'LIST_WATCHLIST' }, options);

// Untrusted content script tampers with storage.sync and storage.local and tries runtime messages.
// Leave both tampered storage values in place across restart, startup, and explicit SYNC_WATCHLIST.
fetchCalls.length = 0;
await boot1.chrome.storage.sync.set({ watchlist: ['injectedchan'] });
await boot1.chrome.storage.local.set({
  protectSyncState: {
    serverConfirmed: [],
    tombstones: ['savedchan'],
    channels: { injectedchan: { state: 'retry', operation: 'add' } },
  },
});
await settle();
const fetchesAfterDirectTamper = [...fetchCalls];
const twitchAdd = await boot1.send({ type: 'ADD_WATCHLIST', login: 'injectedchan' }, twitch);
const twitchRemove = await boot1.send({ type: 'REMOVE_WATCHLIST', login: 'savedchan' }, twitch);
const twitchSync = await boot1.send({ type: 'SYNC_WATCHLIST' }, twitch);
const fetchesAfterTwitchMessages = [...fetchCalls];

// Boot 2: Restart worker with untrusted storage.sync / storage.local changes STILL in place.
const boot2 = await bootWorker();
await boot2.fireStartup();
const serverAfterTamperedStartup = [...serverWatchlist];
const syncStorageAfterTamperedStartup = [...storage.sync.watchlist];
const explicitSyncRes = await boot2.send({ type: 'SYNC_WATCHLIST' }, options);
const serverAfterTamperedExplicitSync = [...serverWatchlist];
const syncStorageAfterTamperedExplicitSync = [...storage.sync.watchlist];
const fetchesDuringTamperedStartupAndSync = [...fetchCalls];

// Legitimate options-page changes:
// 1. Immediate sync succeeds for legitchan.
fetchCalls.length = 0;
const legitAddRes = await boot2.send({ type: 'ADD_WATCHLIST', login: 'legitchan' }, options);
const serverAfterLegitAdd = [...serverWatchlist];

// 2. Transient 503 failures for a legitimate add (retryadd) and removal (savedchan).
failMutations = true;
const retryAddRes = await boot2.send({ type: 'ADD_WATCHLIST', login: 'retryadd' }, options);
const retryRemoveRes = await boot2.send({ type: 'REMOVE_WATCHLIST', login: 'savedchan' }, options);
const serverBeforeRetryRestart = [...serverWatchlist];

// Untrusted tampering again right before restart (trying to inject and delete legitchan).
await boot2.chrome.storage.sync.set({ watchlist: ['injectedafterretry'] });
await boot2.chrome.storage.local.set({
  protectSyncState: {
    serverConfirmed: [],
    tombstones: ['legitchan'],
    channels: {},
  },
});
await settle();

// Boot 3: Restart worker with backend healthy again; onStartup retries only trusted intent.
failMutations = false;
fetchCalls.length = 0;
const boot3 = await bootWorker();
await boot3.fireStartup();
const listAfterRetryRestart = await boot3.send({ type: 'LIST_WATCHLIST' }, options);
const serverAfterRetryRestart = [...serverWatchlist];
const fetchesOnRetryRestart = [...fetchCalls];

console.log(JSON.stringify({
  errors,
  listAfterUpgrade,
  fetchesAfterDirectTamper,
  twitchAdd,
  twitchRemove,
  twitchSync,
  fetchesAfterTwitchMessages,
  serverAfterTamperedStartup,
  syncStorageAfterTamperedStartup,
  explicitSyncRes,
  serverAfterTamperedExplicitSync,
  syncStorageAfterTamperedExplicitSync,
  fetchesDuringTamperedStartupAndSync,
  legitAddRes,
  serverAfterLegitAdd,
  retryAddRes,
  retryRemoveRes,
  serverBeforeRetryRestart,
  listAfterRetryRestart,
  serverAfterRetryRestart,
  fetchesOnRetryRestart,
}));
`

it('keeps backend watchlist intact when untrusted storage changes persist through startup and explicit sync, while legitimate changes sync and retry after restart', () => {
  const execution = spawnSync(process.execPath, ['--experimental-vm-modules', '--input-type=module', '-e', executeWatchlistAuth], {
    input: JSON.stringify(builtChunks), encoding: 'utf8', timeout: 10_000,
  })
  expect(execution.status, execution.stderr).toBe(0)
  const observed = JSON.parse(execution.stdout.trim())
  expect(observed.errors).toEqual([])

  // Existing user's saved list is preserved across upgrade.
  expect(observed.listAfterUpgrade.channels).toEqual(['savedchan'])
  expect(observed.listAfterUpgrade.sync.channels.savedchan.state).toBe('protected')

  // Untrusted direct storage writes and Twitch-tab messages do not mutate the backend.
  expect(observed.fetchesAfterDirectTamper).toEqual([])
  expect(observed.fetchesAfterTwitchMessages).toEqual([])
  expect(observed.twitchAdd).toEqual({ error: 'unauthorized_sender' })
  expect(observed.twitchRemove).toEqual({ error: 'unauthorized_sender' })
  expect(observed.twitchSync).toEqual({ error: 'unauthorized_sender' })

  // Untrusted storage.sync change stayed in place through restart startup and explicit SYNC_WATCHLIST,
  // yet the backend watchlist stayed intact with zero POST/DELETE calls.
  expect(observed.syncStorageAfterTamperedStartup).toEqual(['injectedchan'])
  expect(observed.syncStorageAfterTamperedExplicitSync).toEqual(['injectedchan'])
  expect(observed.serverAfterTamperedStartup).toEqual(['savedchan'])
  expect(observed.serverAfterTamperedExplicitSync).toEqual(['savedchan'])
  expect(observed.explicitSyncRes.channels).toEqual(['savedchan'])
  expect(observed.explicitSyncRes.sync.channels.savedchan.state).toBe('protected')
  expect(observed.fetchesDuringTamperedStartupAndSync.map((c: { method: string; url: string }) => `${c.method} ${c.url}`)).toEqual([
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
  ])

  // Legitimate options-page add syncs immediately.
  expect(observed.legitAddRes.channels).toEqual(['legitchan', 'savedchan'])
  expect(observed.legitAddRes.sync.channels.legitchan.state).toBe('protected')
  expect(observed.serverAfterLegitAdd).toEqual(['legitchan', 'savedchan'])

  // Transient 503 failures record retry intent in trusted storage.
  expect(observed.retryAddRes.channels).toEqual(['legitchan', 'retryadd', 'savedchan'])
  expect(observed.retryAddRes.sync.channels.retryadd).toMatchObject({ state: 'retry', operation: 'add', status: 503 })
  expect(observed.retryRemoveRes.channels).toEqual(['legitchan', 'retryadd'])
  expect(observed.retryRemoveRes.sync.tombstones).toEqual(['savedchan'])
  expect(observed.retryRemoveRes.sync.channels.savedchan).toMatchObject({ state: 'retry', operation: 'remove', status: 503 })
  expect(observed.serverBeforeRetryRestart).toEqual(['legitchan', 'savedchan'])

  // After worker restart, startup retries both legitimate pending changes and ignores tampered storage.
  expect(observed.serverAfterRetryRestart).toEqual(['legitchan', 'retryadd'])
  expect(observed.listAfterRetryRestart.channels).toEqual(['legitchan', 'retryadd'])
  expect(observed.listAfterRetryRestart.sync.serverConfirmed).toEqual(['legitchan', 'retryadd'])
  expect(observed.listAfterRetryRestart.sync.tombstones).toEqual([])
  expect(observed.listAfterRetryRestart.sync.channels.retryadd.state).toBe('protected')
  expect(observed.listAfterRetryRestart.sync.channels.legitchan.state).toBe('protected')
  expect(observed.fetchesOnRetryRestart.map((c: { method: string; url: string; body?: string }) => `${c.method} ${c.url}${c.body ? ' ' + c.body : ''}`)).toEqual([
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
    'POST https://api.streampulse.stream/v1/pulse/watchlist {"login":"retryadd","alwaysTrack":true}',
    'DELETE https://api.streampulse.stream/v1/pulse/watchlist/savedchan',
  ])
}, 30_000)

const executeFirstUpgradeLegacyOnly = String.raw`
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const chunks = JSON.parse(fs.readFileSync(0, 'utf8'));
const errors = [];
const fetchCalls = [];
// Pre-upgrade storage.sync holds one server-confirmed channel plus one extra legacy-only channel.
const storage = { sync: { watchlist: ['confirmedchan', 'legacyonlychan'] }, local: {}, session: {} };
const idbRecords = new Map([[
  'deviceCredential:https://api.streampulse.stream',
  {
    token: 'spdev_' + 'a'.repeat(64),
    principalId: 'b'.repeat(64),
    deviceId: 'dev_' + 'c'.repeat(32),
    expiresAt: '2099-01-01T00:00:00.000Z',
    principalKind: 'device',
  },
]]);
let serverWatchlist = ['confirmedchan'];
let returnCapOnPost = false;

const createIndexedDB = () => ({
  open() {
    const req = {};
    const db = {
      createObjectStore() {},
      close() {},
      transaction() {
        const tx = {};
        const store = {
          get(k) {
            const val = idbRecords.get(k);
            const r = { result: val === undefined ? undefined : structuredClone(val) };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
          put(v, k) {
            idbRecords.set(k, structuredClone(v));
            const r = { result: undefined };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
          delete(k) {
            idbRecords.delete(k);
            const r = { result: undefined };
            queueMicrotask(() => tx.oncomplete && tx.oncomplete());
            return r;
          },
        };
        tx.objectStore = () => store;
        return tx;
      },
    };
    req.result = db;
    queueMicrotask(() => req.onsuccess && req.onsuccess());
    return req;
  },
});

const settle = async () => { for (let i = 0; i < 16; i++) await new Promise(setImmediate); };
process.on('unhandledRejection', error => errors.push(String(error)));

async function bootWorker() {
  const messageListeners = [];
  const startupListeners = [];
  const installedListeners = [];
  const event = () => ({ addListener() {} });
  const area = name => ({
    async get(keys) {
      const bag = storage[name];
      if (typeof keys === 'string') return { [keys]: bag[keys] };
      if (Array.isArray(keys)) return Object.fromEntries(keys.map(key => [key, bag[key]]));
      return { ...keys, ...bag };
    },
    async set(values) {
      for (const [k, v] of Object.entries(values)) storage[name][k] = structuredClone(v);
    },
    async remove(key) { delete storage[name][key]; },
  });
  const chrome = {
    runtime: {
      id: 'test-extension',
      getURL: file => 'chrome-extension://test-extension/' + file,
      onMessage: { addListener(listener) { messageListeners.push(listener); } },
      onStartup: { addListener(listener) { startupListeners.push(listener); } },
      onInstalled: { addListener(listener) { installedListeners.push(listener); } },
      async sendMessage() {},
    },
    tabs: { onUpdated: event() },
    storage: { sync: area('sync'), local: area('local'), session: area('session'), onChanged: event() },
  };
  const context = vm.createContext({
    chrome, indexedDB: createIndexedDB(), URL, Headers, Response, AbortController, Event, EventTarget, TextEncoder, TextDecoder,
    console, setTimeout, clearTimeout, queueMicrotask, structuredClone,
    crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000001' },
    location: { href: 'chrome-extension://test-extension/background/service-worker.js' },
    self: new EventTarget(),
    async fetch(url, init = {}) {
      const method = (init.method || 'GET').toUpperCase();
      const body = typeof init.body === 'string' ? init.body : undefined;
      fetchCalls.push({ method, url: String(url), body });
      if (String(url).endsWith('/v1/pulse/watchlist') && method === 'GET') {
        const items = serverWatchlist.map(login => ({ login, alwaysTrack: true }));
        return new Response(JSON.stringify({ items }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (String(url).endsWith('/v1/pulse/watchlist') && method === 'POST') {
        if (returnCapOnPost) return new Response(JSON.stringify({ error: 'cap_reached' }), { status: 409, headers: { 'content-type': 'application/json' } });
        const parsed = JSON.parse(body || '{}');
        if (parsed.login && !serverWatchlist.includes(parsed.login)) serverWatchlist.push(parsed.login);
        serverWatchlist.sort();
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (String(url).includes('/v1/pulse/watchlist/') && method === 'DELETE') {
        const login = decodeURIComponent(String(url).split('/v1/pulse/watchlist/')[1]);
        serverWatchlist = serverWatchlist.filter(item => item !== login);
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      throw new Error('Unexpected fetch: ' + method + ' ' + url);
    },
  });
  const modules = new Map();
  function moduleFor(file) {
    if (!modules.has(file)) {
      modules.set(file, new vm.SourceTextModule(chunks[file], {
        context, identifier: file,
        importModuleDynamically() { throw new Error('Dynamic import unavailable'); },
      }));
    }
    return modules.get(file);
  }
  const worker = moduleFor('background/service-worker.js');
  await worker.link((specifier, importer) => moduleFor(path.posix.join(path.posix.dirname(importer.identifier), specifier)));
  await worker.evaluate();
  await settle();
  return {
    send: (message, sender) => new Promise(resolve => messageListeners[0](message, sender, resolve)),
    fireInstalled: async reason => { installedListeners[0]({ reason }); await settle(); },
    fireStartup: async () => { startupListeners[0](); await settle(); },
  };
}

const twitch = { id: 'test-extension', frameId: 0, tab: { url: 'https://www.twitch.tv/legacyonlychan' } };
const options = { id: 'test-extension', url: 'chrome-extension://test-extension/options/index.html' };

// 1. First upgrade: server has confirmedchan; storage.sync also has legacyonlychan.
const boot1 = await bootWorker();
await boot1.fireInstalled('update');
const listAfterUpgrade = await boot1.send({ type: 'LIST_WATCHLIST' }, options);
const serverAfterUpgrade = [...serverWatchlist];
const fetchesOnUpgrade = [...fetchCalls];

// 2. Restart worker: startup + explicit SYNC_WATCHLIST + rejected Twitch ADD_WATCHLIST keep backend intact.
fetchCalls.length = 0;
const boot2 = await bootWorker();
await boot2.fireStartup();
const syncAfterRestart = await boot2.send({ type: 'SYNC_WATCHLIST' }, options);
const twitchAddLegacy = await boot2.send({ type: 'ADD_WATCHLIST', login: 'legacyonlychan' }, twitch);
const listAfterRestart = await boot2.send({ type: 'LIST_WATCHLIST' }, options);
const serverAfterRestart = [...serverWatchlist];
const fetchesOnRestart = [...fetchCalls];

// 3. Explicit choice gets HTTP 409 (watchlist full) -> stays in legacyUnconfirmed with cap state.
fetchCalls.length = 0;
returnCapOnPost = true;
const capChoiceRes = await boot2.send({ type: 'ADD_WATCHLIST', login: 'legacyonlychan' }, options);
const serverAfterCap = [...serverWatchlist];

// 4. Restart worker with a slot freed: no automatic POST happens; cap state and Try again intent persist.
returnCapOnPost = false;
fetchCalls.length = 0;
const boot3 = await bootWorker();
await boot3.fireStartup();
const syncAfterCapRestart = await boot3.send({ type: 'SYNC_WATCHLIST' }, options);
const listAfterCapRestart = await boot3.send({ type: 'LIST_WATCHLIST' }, options);
const serverAfterCapRestart = [...serverWatchlist];
const fetchesAfterCapRestart = [...fetchCalls];

// 5. Explicit retry in the extension options page syncs legacyonlychan to the backend.
fetchCalls.length = 0;
const chooseLegacyRes = await boot3.send({ type: 'ADD_WATCHLIST', login: 'legacyonlychan' }, options);
const serverAfterChoice = [...serverWatchlist];
const fetchesOnChoice = [...fetchCalls];

console.log(JSON.stringify({
  errors,
  listAfterUpgrade,
  serverAfterUpgrade,
  fetchesOnUpgrade,
  syncAfterRestart,
  twitchAddLegacy,
  listAfterRestart,
  serverAfterRestart,
  fetchesOnRestart,
  capChoiceRes,
  serverAfterCap,
  syncAfterCapRestart,
  listAfterCapRestart,
  serverAfterCapRestart,
  fetchesAfterCapRestart,
  chooseLegacyRes,
  serverAfterChoice,
  fetchesOnChoice,
}));
`

it('preserves legacy-only channels on first upgrade without mutating the backend across restart until explicitly chosen in the extension', () => {
  const execution = spawnSync(process.execPath, ['--experimental-vm-modules', '--input-type=module', '-e', executeFirstUpgradeLegacyOnly], {
    input: JSON.stringify(builtChunks), encoding: 'utf8', timeout: 10_000,
  })
  expect(execution.status, execution.stderr).toBe(0)
  const observed = JSON.parse(execution.stdout.trim())
  expect(observed.errors).toEqual([])

  // Upgrade preserves both channels for visibility, confirms confirmedchan, and leaves backend untouched.
  expect(observed.listAfterUpgrade.channels).toEqual(['confirmedchan', 'legacyonlychan'])
  expect(observed.listAfterUpgrade.sync.channels.confirmedchan.state).toBe('protected')
  expect(observed.listAfterUpgrade.sync.channels.legacyonlychan).toBeUndefined()
  expect(observed.listAfterUpgrade.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
  expect(observed.serverAfterUpgrade).toEqual(['confirmedchan'])
  expect(observed.fetchesOnUpgrade.map((c: { method: string; url: string }) => `${c.method} ${c.url}`)).toEqual([
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
  ])

  // Restart, startup sync, explicit SYNC_WATCHLIST, and Twitch-tab attempts still leave backend intact.
  expect(observed.twitchAddLegacy).toEqual({ error: 'unauthorized_sender' })
  expect(observed.syncAfterRestart.channels).toEqual(['confirmedchan', 'legacyonlychan'])
  expect(observed.syncAfterRestart.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
  expect(observed.listAfterRestart.channels).toEqual(['confirmedchan', 'legacyonlychan'])
  expect(observed.listAfterRestart.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
  expect(observed.serverAfterRestart).toEqual(['confirmedchan'])
  expect(observed.fetchesOnRestart.map((c: { method: string; url: string }) => `${c.method} ${c.url}`)).toEqual([
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
  ])

  // HTTP 409 keeps the channel in legacyUnconfirmed with cap state, and restarting with a free slot does not auto-POST.
  expect(observed.capChoiceRes.sync.channels.legacyonlychan).toMatchObject({ state: 'cap', operation: 'add', status: 409 })
  expect(observed.capChoiceRes.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
  expect(observed.serverAfterCap).toEqual(['confirmedchan'])
  expect(observed.syncAfterCapRestart.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
  expect(observed.syncAfterCapRestart.sync.channels.legacyonlychan).toMatchObject({ state: 'cap', status: 409 })
  expect(observed.listAfterCapRestart.sync.legacyUnconfirmed).toEqual(['legacyonlychan'])
  expect(observed.listAfterCapRestart.sync.channels.legacyonlychan).toMatchObject({ state: 'cap', status: 409 })
  expect(observed.serverAfterCapRestart).toEqual(['confirmedchan'])
  expect(observed.fetchesAfterCapRestart.map((c: { method: string; url: string }) => `${c.method} ${c.url}`)).toEqual([
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
    'GET https://api.streampulse.stream/v1/pulse/watchlist',
  ])

  // Explicitly choosing the extra legacy-only channel in the extension syncs it to the backend.
  expect(observed.chooseLegacyRes.channels).toEqual(['confirmedchan', 'legacyonlychan'])
  expect(observed.chooseLegacyRes.sync.channels.legacyonlychan.state).toBe('protected')
  expect(observed.chooseLegacyRes.sync.serverConfirmed).toEqual(['confirmedchan', 'legacyonlychan'])
  expect(observed.chooseLegacyRes.sync.legacyUnconfirmed).toBeUndefined()
  expect(observed.serverAfterChoice).toEqual(['confirmedchan', 'legacyonlychan'])
  expect(observed.fetchesOnChoice.map((c: { method: string; url: string; body?: string }) => `${c.method} ${c.url}${c.body ? ' ' + c.body : ''}`)).toEqual([
    'POST https://api.streampulse.stream/v1/pulse/watchlist {"login":"legacyonlychan","alwaysTrack":true}',
  ])
}, 30_000)
