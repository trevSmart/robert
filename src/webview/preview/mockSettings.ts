/**
 * Simulated settings backend for the browser preview, so the settings dialog opens with the
 * real fields: they come from `contributes.configuration` in package.json, grouped and labelled
 * by the same helpers as the host (`src/settings/settingsSchema.ts`), and their values follow
 * the same precedence (workspace > user > default) as `SettingsService.buildField`.
 *
 * Edits are kept in memory only: they change what the dialog shows until the page reloads, and
 * the rest of the preview ignores them. Nothing is written anywhere.
 */
import manifest from '../../../package.json';
import type { CredentialFieldModel, SettingFieldModel, SettingsScope, SettingsStateMessage, SettingValueSource } from '../../settings/protocol';
import { envVarForSetting, groupForSetting, SETTING_GROUPS, type SettingSchema, settingLabel } from '../../settings/settingsSchema';
import { CURRENT_USER, PROJECTS } from './fixtures';

type Store = Record<SettingsScope, Record<string, unknown>>;

const schema: Record<string, SettingSchema> = (() => {
	const configuration = (manifest as { contributes?: { configuration?: unknown } }).contributes?.configuration as { properties?: Record<string, SettingSchema> } | Array<{ properties?: Record<string, SettingSchema> }> | undefined;
	const blocks = Array.isArray(configuration) ? configuration : configuration ? [configuration] : [];
	return Object.assign({}, ...blocks.map(block => block.properties ?? {}));
})();

/** A plausible configured workspace: Jira with the preview's sample projects. */
const store: Store = {
	user: { 'robert.jiraEmail': CURRENT_USER.emailAddress },
	workspace: {
		'robert.provider': 'jira',
		'robert.jiraBaseUrl': 'https://example.atlassian.net',
		'robert.jiraProjectKey': PROJECTS.join(', ')
	}
};

const storedCredentials: Record<CredentialFieldModel['id'], boolean> = { jira: true, rally: false };

function isSet(value: unknown): boolean {
	return value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');
}

function buildField(key: string, entry: SettingSchema): SettingFieldModel {
	const type = (['string', 'boolean', 'number', 'integer'].includes(entry.type ?? '') ? entry.type : 'string') as SettingFieldModel['type'];
	const values = { user: store.user[key], workspace: store.workspace[key] };
	const explicit: Array<[SettingValueSource, unknown]> = [
		['workspace', values.workspace],
		['user', values.user]
	];
	const found = explicit.find(([, value]) => isSet(value));
	const scopes: SettingsScope[] = entry.scope === 'application' || entry.scope === 'machine' ? ['user'] : ['user', 'workspace'];
	return {
		key,
		label: settingLabel(key),
		description: entry.description ?? (entry.markdownDescription ?? '').replace(/[`*_]/g, ''),
		type,
		enum: entry.enum,
		enumDescriptions: entry.enumDescriptions,
		minimum: entry.minimum,
		maximum: entry.maximum,
		defaultValue: entry.default,
		group: groupForSetting(key),
		scopes,
		values,
		env: { name: envVarForSetting(key), isSet: false },
		effectiveValue: found ? found[1] : entry.default,
		effectiveSource: found ? found[0] : 'default'
	};
}

function effective(key: string): unknown {
	return [store.workspace[key], store.user[key]].find(isSet) ?? schema[key]?.default;
}

function credentials(): CredentialFieldModel[] {
	const jiraUrl = String(effective('robert.jiraBaseUrl') ?? '');
	const jiraEmail = String(effective('robert.jiraEmail') ?? '');
	const rallyInstance = String(effective('robert.rallyInstance') ?? '');
	const jiraComplete = Boolean(jiraUrl && jiraEmail);
	return [
		{
			id: 'jira',
			label: 'API Token',
			group: 'Jira Cloud',
			connectionLabel: [jiraUrl, jiraEmail].filter(Boolean).join(' · '),
			connectionComplete: jiraComplete,
			incompleteReason: jiraComplete ? undefined : 'Set the Jira base URL and email first.',
			stored: jiraComplete && storedCredentials.jira,
			source: jiraComplete && storedCredentials.jira ? 'keychain' : 'none',
			envVar: 'ROBERT_JIRA_API_TOKEN'
		},
		{
			id: 'rally',
			label: 'API Key',
			group: 'Rally',
			connectionLabel: rallyInstance,
			connectionComplete: Boolean(rallyInstance),
			incompleteReason: rallyInstance ? undefined : 'Set the Rally instance first.',
			stored: Boolean(rallyInstance) && storedCredentials.rally,
			source: Boolean(rallyInstance) && storedCredentials.rally ? 'keychain' : 'none',
			envVar: 'ROBERT_RALLY_API_KEY'
		}
	];
}

export function settingsState(): SettingsStateMessage {
	const repo = String((manifest as { repository?: { url?: string } }).repository?.url ?? '').replace(/\.git$/, '');
	const fields = Object.entries(schema)
		.filter(([key]) => key.startsWith('robert.'))
		.sort(([a, sa], [b, sb]) => (sa.order ?? Number.MAX_SAFE_INTEGER) - (sb.order ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b))
		.map(([key, entry]) => buildField(key, entry));
	return {
		command: 'settingsState',
		host: { kind: 'vscode', hasWorkspace: true, workspaceName: 'robert-preview', defaultScope: 'workspace', canOpenNativeSettings: true },
		about: {
			name: (manifest as { displayName?: string }).displayName ?? 'Robert',
			version: (manifest as { version?: string }).version ?? '',
			description: 'Browser preview with sample data',
			host: 'Browser preview',
			links: repo
				? [
						{ label: 'Release notes', url: `${repo}/blob/main/CHANGELOG.md` },
						{ label: 'Report an issue', url: `${repo}/issues` },
						{ label: 'Source code', url: repo }
					]
				: []
		},
		fields,
		credentials: credentials(),
		groups: SETTING_GROUPS.map(group => group.title)
	};
}

/** Applies a write from the dialog in memory. Returns an error message for an invalid write. */
export function applySettingsWrite(message: Record<string, unknown>): string | null {
	switch (message.command) {
		case 'settingsUpdate': {
			const key = String(message.key ?? '');
			const scope = message.scope === 'user' ? 'user' : 'workspace';
			if (!schema[key]) return `Unknown setting: ${key}`;
			if (message.value === null || message.value === undefined || message.value === '') delete store[scope][key];
			else store[scope][key] = message.value;
			return null;
		}
		case 'settingsSetSecret': {
			if (!String(message.value ?? '').trim()) return 'Enter a value to store.';
			storedCredentials[message.id === 'rally' ? 'rally' : 'jira'] = true;
			return null;
		}
		case 'settingsClearSecret':
			storedCredentials[message.id === 'rally' ? 'rally' : 'jira'] = false;
			return null;
		default:
			return null;
	}
}
