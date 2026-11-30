import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigurationStore, type SecretCodec, type SettingSchema } from './ConfigurationStore';
import { FileMemento } from './FileMemento';
import { SecretStore, SecureStorageUnavailableError } from './SecretStore';
import { injectTheme, buildThemeCss } from './theme';
import { Uri } from './Uri';
import { createVscodeShim } from './vscodeShim';

const SCHEMA: Record<string, SettingSchema> = {
	'robert.provider': { type: 'string', default: 'jira', enum: ['jira', 'rally'] },
	'robert.jiraEmail': { type: 'string', default: '' },
	'robert.debugMode': { type: 'boolean', default: false },
	'robert.collaboration.enabled': { type: 'boolean', default: false }
};

/** Reversible fake codec so tests can assert values are not stored in plain text. */
const fakeCodec: SecretCodec = {
	isAvailable: () => true,
	encrypt: plain => Buffer.from(plain).toString('base64'),
	decrypt: encoded => Buffer.from(encoded, 'base64').toString()
};

let tmpDir: string;

beforeEach(() => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'robert-standalone-'));
});

afterEach(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('ConfigurationStore', () => {
	it('returns manifest defaults for unset keys, like VS Code', () => {
		const store = new ConfigurationStore(path.join(tmpDir, 'settings.json'), SCHEMA);
		const config = store.getConfiguration('robert');
		expect(config.get('provider')).toBe('jira');
		expect(config.get('debugMode')).toBe(false);
		expect(config.get('collaboration.enabled')).toBe(false);
		expect(config.get('unknownKey', 'fallback')).toBe('fallback');
	});

	it('persists updates and reloads them from disk', async () => {
		const file = path.join(tmpDir, 'settings.json');
		const store = new ConfigurationStore(file, SCHEMA);
		await store.getConfiguration('robert').update('jiraEmail', 'me@example.com');
		await store.getConfiguration('robert').update('collaboration.enabled', true);

		const reloaded = new ConfigurationStore(file, SCHEMA);
		expect(reloaded.getConfiguration('robert').get('jiraEmail')).toBe('me@example.com');
		expect(reloaded.getConfiguration('robert').get('collaboration.enabled')).toBe(true);
	});

	it('fires change events when the explicit user value changes', () => {
		const file = path.join(tmpDir, 'settings.json');
		const store = new ConfigurationStore(file, SCHEMA);
		const events: Array<(key: string) => boolean> = [];
		store.onDidChange(event => events.push(key => event.affectsConfiguration(key)));

		// No-op updates: unset -> unset, and the same explicit value twice.
		expect(store.update({ 'robert.provider': undefined })).toEqual([]);
		expect(events).toHaveLength(0);

		expect(store.update({ 'robert.provider': 'rally', 'robert.collaboration.enabled': true })).toEqual(['robert.provider', 'robert.collaboration.enabled']);
		expect(events).toHaveLength(1);
		expect(events[0]('robert.provider')).toBe(true);
		expect(events[0]('robert.collaboration')).toBe(true);
		expect(events[0]('robert.jiraEmail')).toBe(false);

		expect(store.update({ 'robert.provider': 'rally' })).toEqual([]);
		expect(events).toHaveLength(1);
	});

	it('treats choosing or removing a default-valued setting as a change (it overrides env vars)', () => {
		const file = path.join(tmpDir, 'settings.json');
		const store = new ConfigurationStore(file, SCHEMA);
		const events: Array<(key: string) => boolean> = [];
		store.onDidChange(event => events.push(key => event.affectsConfiguration(key)));

		// Unset -> explicit value equal to the manifest default.
		expect(store.update({ 'robert.provider': 'jira', 'robert.debugMode': false })).toEqual(['robert.provider', 'robert.debugMode']);
		expect(events).toHaveLength(1);
		const reloaded = new ConfigurationStore(file, SCHEMA);
		expect(reloaded.getUserValue('robert.provider')).toBe('jira');
		expect(reloaded.getUserValue('robert.debugMode')).toBe(false);

		// Explicit default -> unset.
		expect(store.update({ 'robert.provider': undefined })).toEqual(['robert.provider']);
		expect(events).toHaveLength(2);
		expect(new ConfigurationStore(file, SCHEMA).getUserValue('robert.provider')).toBeUndefined();
	});

	it('still decrypts API credentials stored as settings by older versions, so they can be migrated', () => {
		const file = path.join(tmpDir, 'settings.json');
		fs.writeFileSync(file, JSON.stringify({ 'robert.jiraApiToken': { __encrypted: fakeCodec.encrypt('top-secret') }, 'robert.jiraEmail': 'me@example.com' }));
		const store = new ConfigurationStore(file, SCHEMA, fakeCodec);
		expect(store.getConfiguration('robert').inspect('jiraApiToken')?.globalValue).toBe('top-secret');

		// Removing the legacy key works even though it is no longer in the schema.
		expect(store.update({ 'robert.jiraApiToken': undefined })).toEqual(['robert.jiraApiToken']);
		expect(fs.readFileSync(file, 'utf8')).not.toContain('jiraApiToken');
		expect(store.getUserValue('robert.jiraEmail')).toBe('me@example.com');
	});

	it('treats an undecryptable legacy credential as unset instead of throwing', () => {
		const file = path.join(tmpDir, 'settings.json');
		fs.writeFileSync(file, JSON.stringify({ 'robert.jiraApiToken': { __encrypted: 'garbage' } }));
		const brokenCodec: SecretCodec = {
			...fakeCodec,
			decrypt: () => {
				throw new Error('bad key');
			}
		};
		const store = new ConfigurationStore(file, SCHEMA, brokenCodec);
		expect(store.getConfiguration('robert').get('jiraApiToken')).toBeUndefined();
	});

	it('reads the schema from the real extension manifest', () => {
		const schema = ConfigurationStore.readSchemaFromManifest(path.resolve(__dirname, '../../../package.json'));
		expect(schema['robert.provider']?.enum).toEqual(['jira', 'rally']);
		// Credentials are not settings any more: they live in the OS keychain.
		expect(schema['robert.jiraApiToken']).toBeUndefined();
		expect(schema['robert.rallyApiKey']).toBeUndefined();
		// Every setting can be saved per workspace too.
		expect(Object.values(schema).every(entry => entry.scope !== 'application')).toBe(true);
	});
});

describe('SecretStore', () => {
	it('stores values encrypted at rest and reads them back', async () => {
		const file = path.join(tmpDir, 'secrets.json');
		const store = new SecretStore(file, fakeCodec);
		const changes: string[] = [];
		store.onDidChange(event => changes.push(event.key));

		await store.store('robert.credential.jira:x', 'top-secret');
		expect(fs.readFileSync(file, 'utf8')).not.toContain('top-secret');
		expect(await new SecretStore(file, fakeCodec).get('robert.credential.jira:x')).toBe('top-secret');
		expect(await store.keys()).toEqual(['robert.credential.jira:x']);

		await store.delete('robert.credential.jira:x');
		expect(await store.get('robert.credential.jira:x')).toBeUndefined();
		expect(changes).toEqual(['robert.credential.jira:x', 'robert.credential.jira:x']);
	});

	it('keeps a credential in memory when deleting it from disk fails, so a retry really deletes it', async () => {
		const dir = path.join(tmpDir, 'profile');
		const file = path.join(dir, 'secrets.json');
		const store = new SecretStore(file, fakeCodec);
		await store.store('k', 'top-secret');
		fs.chmodSync(dir, 0o500);
		try {
			await expect(store.delete('k')).rejects.toThrow();
			expect(await store.get('k')).toBe('top-secret');
		} finally {
			fs.chmodSync(dir, 0o700);
		}
		await store.delete('k');
		expect(await store.get('k')).toBeUndefined();
		expect(await new SecretStore(file, fakeCodec).get('k')).toBeUndefined();
	});

	it('refuses to store anything when the OS keychain is unavailable', async () => {
		const file = path.join(tmpDir, 'secrets.json');
		const store = new SecretStore(file, { ...fakeCodec, isAvailable: () => false });
		await expect(store.store('k', 'top-secret')).rejects.toThrow(SecureStorageUnavailableError);
		await expect(store.store('k', 'top-secret')).rejects.toThrow(/ROBERT_JIRA_API_TOKEN/);
		expect(fs.existsSync(file)).toBe(false);
	});

	it('treats an undecryptable value as unset', async () => {
		const file = path.join(tmpDir, 'secrets.json');
		fs.writeFileSync(file, JSON.stringify({ k: 'garbage' }));
		const store = new SecretStore(file, {
			...fakeCodec,
			decrypt: () => {
				throw new Error('bad key');
			}
		});
		expect(await store.get('k')).toBeUndefined();
	});
});

describe('FileMemento', () => {
	it('stores, reads back and deletes values', async () => {
		const file = path.join(tmpDir, 'state.json');
		const memento = new FileMemento(file);
		expect(memento.get('favorites', [])).toEqual([]);

		await memento.update('favorites', [{ id: 'US1' }]);
		expect(new FileMemento(file).get('favorites')).toEqual([{ id: 'US1' }]);

		await memento.update('favorites', undefined);
		expect(new FileMemento(file).get('favorites')).toBeUndefined();
		expect(memento.keys()).toEqual([]);
	});
});

describe('Uri', () => {
	it('round-trips file paths and joins segments', () => {
		const root = Uri.file(tmpDir);
		const joined = Uri.joinPath(root, 'resources', 'icons', 'robert logo.png');
		expect(joined.fsPath).toBe(path.join(tmpDir, 'resources', 'icons', 'robert logo.png'));
		expect(joined.toString()).toContain('robert%20logo.png');
	});

	it('parses web URLs', () => {
		const uri = Uri.parse('https://example.atlassian.net/browse/DSS-1?x=1#top');
		expect(uri.scheme).toBe('https');
		expect(uri.authority).toBe('example.atlassian.net');
		expect(uri.toString()).toBe('https://example.atlassian.net/browse/DSS-1?x=1#top');
	});

	it('keeps URIs without an authority (mailto) without the // separator', () => {
		expect(Uri.parse('mailto:ana@example.com').toString()).toBe('mailto:ana%40example.com');
	});
});

describe('theme injection', () => {
	it('adds the theme stylesheet first in <head> and the theme class to <body>', () => {
		const html = injectTheme('<html><head><meta charset="UTF-8"><link rel="stylesheet" href="app.css"></head><body><div id="root"></div></body></html>', 'dark');
		expect(html.indexOf('_robertStandaloneTheme')).toBeLessThan(html.indexOf('app.css'));
		expect(html).toContain('<body class="vscode-dark" data-vscode-theme-kind="vscode-dark">');
	});

	it('merges with an existing body class', () => {
		const html = injectTheme('<head></head><body class="app">', 'light');
		expect(html).toContain('class="vscode-light app"');
	});

	it('defines every --vscode-* variable used by the webview sources', () => {
		const webviewDir = path.resolve(__dirname, '../../webview');
		const used = new Set<string>();
		const walk = (dir: string) => {
			for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
				const full = path.join(dir, entry.name);
				if (entry.isDirectory()) {
					walk(full);
				} else if (/\.(tsx?|html|css)$/.test(entry.name)) {
					for (const match of fs.readFileSync(full, 'utf8').matchAll(/var\(\s*(--vscode-[a-zA-Z0-9-]+)/g)) {
						used.add(match[1]);
					}
				}
			}
		};
		walk(webviewDir);
		for (const kind of ['dark', 'light'] as const) {
			const css = buildThemeCss(kind);
			const missing = [...used].filter(name => !css.includes(`${name}:`));
			expect(missing, `${kind} theme is missing variables`).toEqual([]);
		}
	});
});

describe('vscode shim', () => {
	const createShim = () => {
		const config = new ConfigurationStore(path.join(tmpDir, 'settings.json'), SCHEMA);
		const notify = vi.fn();
		const openExternal = vi.fn(async () => true);
		const shim = createVscodeShim({
			config,
			appName: 'Robert',
			createLogChannel: () => ({ info: vi.fn() }) as never,
			notify,
			openExternal,
			readClipboard: () => 'clip',
			writeClipboard: vi.fn()
		});
		return { shim, config, notify, openExternal };
	};

	it('routes notifications and external links to the host', async () => {
		const { shim, notify, openExternal } = createShim();
		await shim.window.showErrorMessage('boom');
		await shim.env.openExternal(shim.Uri.parse('https://example.com/a'));
		expect(notify).toHaveBeenCalledWith('error', 'boom');
		expect(openExternal).toHaveBeenCalledWith('https://example.com/a');
		expect(await shim.env.clipboard.readText()).toBe('clip');
	});

	it('runs registered commands and ignores VS Code-only ones', async () => {
		const { shim } = createShim();
		const handler = vi.fn(() => 42);
		shim.commands.registerCommand('robert.reload', handler);
		expect(await shim.commands.executeCommand('robert.reload', 'x')).toBe(42);
		expect(handler).toHaveBeenCalledWith('x');
		await expect(shim.commands.executeCommand('setContext', 'robertWebviewFocused', true)).resolves.toBeUndefined();
	});

	it('forwards configuration changes to onDidChangeConfiguration listeners', async () => {
		const { shim } = createShim();
		const seen: boolean[] = [];
		shim.workspace.onDidChangeConfiguration(event => seen.push(event.affectsConfiguration('robert.provider')));
		await shim.workspace.getConfiguration('robert').update('provider', 'rally', shim.ConfigurationTarget.Global);
		expect(seen).toEqual([true]);
	});

	it('reports VS Code-only features as unavailable instead of crashing', async () => {
		const { shim } = createShim();
		await expect(shim.workspace.openTextDocument()).rejects.toThrow(/standalone/);
		expect(await shim.lm.selectChatModels()).toEqual([]);
	});
});
