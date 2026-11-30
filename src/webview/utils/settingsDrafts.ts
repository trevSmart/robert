import type { CredentialFieldModel, SettingFieldModel, SettingsScope } from '../../settings/protocol';

/**
 * Unsaved changes of the settings dialog. The dialog edits a copy of the settings:
 * nothing reaches the host until the user presses Save, and Cancel drops it all.
 *
 * A draft is keyed by scope and setting (`workspace:robert.jiraEmail`). Its value is
 * what the control holds (raw text for text fields); `null` means "remove the value
 * from this scope". `baseline` is the stored value when editing started, to notice
 * a change made elsewhere meanwhile.
 */
export interface SettingDraft {
	value: unknown;
	baseline: unknown;
}

export type SettingDrafts = Record<string, SettingDraft>;

/** A credential to store or remove when the dialog is saved. Never sent anywhere before that. */
export type CredentialDraft = { action: 'set'; value: string } | { action: 'clear' };

export type CredentialDrafts = Partial<Record<CredentialFieldModel['id'], CredentialDraft>>;

export interface SettingWrite {
	key: string;
	scope: SettingsScope;
	/** `null` removes the value from the scope. */
	value: unknown;
}

export const draftKey = (scope: SettingsScope, key: string) => `${scope}:${key}`;

const isRemoval = (value: unknown) => value === undefined || value === null;

/** Value to write for a draft: blank text removes the setting, like the host does. */
export function normalizeDraftValue(value: unknown): unknown {
	if (typeof value === 'string' && value.trim() === '') return null;
	return value === undefined ? null : value;
}

/** Same setting value, whether it comes as text (a typed number) or typed. Trailing spaces do not count. */
export function sameSettingValue(a: unknown, b: unknown): boolean {
	const left = normalizeDraftValue(a);
	const right = normalizeDraftValue(b);
	if (isRemoval(left) || isRemoval(right)) return isRemoval(left) && isRemoval(right);
	return String(left).trim() === String(right).trim();
}

const storedValue = (field: SettingFieldModel, scope: SettingsScope) => (scope === 'workspace' ? field.values.workspace : field.values.user);

/** The draft of a setting in a scope, when it would change what is stored there. */
export function dirtyDraft(drafts: SettingDrafts, field: SettingFieldModel, scope: SettingsScope): SettingDraft | undefined {
	const draft = drafts[draftKey(scope, field.key)];
	return draft && !sameSettingValue(draft.value, storedValue(field, scope)) ? draft : undefined;
}

/** The field as it will be once the drafts are saved (scope values replaced by the pending ones). */
export function withDrafts(field: SettingFieldModel, drafts: SettingDrafts): SettingFieldModel {
	const values = { ...field.values };
	for (const scope of ['user', 'workspace'] as const) {
		const draft = dirtyDraft(drafts, field, scope);
		if (!draft) continue;
		const value = normalizeDraftValue(draft.value);
		values[scope] = value === null ? undefined : value;
	}
	return { ...field, values };
}

/** Writes that Save sends, in the order of the fields. */
export function pendingSettingWrites(fields: SettingFieldModel[], drafts: SettingDrafts): SettingWrite[] {
	const writes: SettingWrite[] = [];
	for (const field of fields) {
		for (const scope of ['user', 'workspace'] as const) {
			const draft = dirtyDraft(drafts, field, scope);
			if (draft) writes.push({ key: field.key, scope, value: normalizeDraftValue(draft.value) });
		}
	}
	return writes;
}

/** Value in effect for a field: workspace folder > workspace > user > environment variable > default. */
export function effectiveValue(field: SettingFieldModel): unknown {
	for (const value of [field.values.workspaceFolder, field.values.workspace, field.values.user]) {
		if (!isRemoval(value)) return value;
	}
	return field.env.isSet ? field.env.value : field.defaultValue;
}

/** Settings that name the connection a credential belongs to (mirrors SettingsManager.getCredentialStatus). */
const CONNECTION_KEYS: Record<CredentialFieldModel['id'], string[]> = {
	jira: ['robert.jiraBaseUrl', 'robert.jiraEmail'],
	rally: ['robert.rallyInstance']
};

export interface PendingConnection {
	label: string;
	complete: boolean;
	incompleteReason?: string;
}

/**
 * The connection a credential will be stored for once the drafts are saved, or
 * undefined when the drafts do not change it (the host's own model applies).
 */
export function pendingConnection(id: CredentialFieldModel['id'], fields: SettingFieldModel[], drafts: SettingDrafts): PendingConnection | undefined {
	const connectionFields = CONNECTION_KEYS[id].map(key => fields.find(field => field.key === key));
	const changed = connectionFields.some(field => field && (dirtyDraft(drafts, field, 'user') || dirtyDraft(drafts, field, 'workspace')));
	if (!changed) return undefined;
	const [first, second] = connectionFields.map(field => (field ? String(effectiveValue(withDrafts(field, drafts)) ?? '').trim() : ''));
	if (id === 'jira') {
		const baseUrl = first;
		const email = second;
		const label = email ? `${baseUrl} · ${email}` : baseUrl;
		if (!baseUrl) return { label, complete: false, incompleteReason: 'Set the Jira base URL first.' };
		if (!email) return { label, complete: false, incompleteReason: 'Set the Jira email first: the token is stored for each site and account.' };
		return { label, complete: true };
	}
	if (!first) return { label: first, complete: false, incompleteReason: 'Set the Rally instance URL first.' };
	return { label: first, complete: true };
}
