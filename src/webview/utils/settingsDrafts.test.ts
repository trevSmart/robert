import { describe, it, expect } from 'vitest';
import type { SettingFieldModel } from '../../settings/protocol';
import { dirtyDraft, draftKey, effectiveValue, normalizeDraftValue, pendingConnection, pendingSettingWrites, sameSettingValue, withDrafts, type SettingDrafts } from './settingsDrafts';

function field(key: string, values: SettingFieldModel['values'] = {}, extra: Partial<SettingFieldModel> = {}): SettingFieldModel {
	return {
		key,
		label: key,
		description: '',
		type: 'string',
		group: 'General',
		scopes: ['user', 'workspace'],
		values,
		env: { name: 'ROBERT_X', isSet: false },
		effectiveValue: undefined,
		effectiveSource: 'default',
		...extra
	};
}

const draft = (value: unknown, baseline?: unknown) => ({ value, baseline });

describe('settingsDrafts', () => {
	it('treats blank text as removing the value', () => {
		expect(normalizeDraftValue('   ')).toBeNull();
		expect(normalizeDraftValue(undefined)).toBeNull();
		expect(normalizeDraftValue(' DSS ')).toBe(' DSS ');
		expect(normalizeDraftValue(false)).toBe(false);
	});

	it('compares typed and stored values', () => {
		expect(sameSettingValue('30', 30)).toBe(true);
		expect(sameSettingValue('abc ', 'abc')).toBe(true);
		expect(sameSettingValue('', undefined)).toBe(true);
		expect(sameSettingValue(null, '')).toBe(true);
		expect(sameSettingValue(false, undefined)).toBe(false);
		expect(sameSettingValue('a', 'b')).toBe(false);
	});

	it('only counts drafts that change what is stored', () => {
		const email = field('robert.jiraEmail', { user: 'me@acme.com' });
		const drafts: SettingDrafts = {
			[draftKey('user', email.key)]: draft('me@acme.com', 'me@acme.com'),
			[draftKey('workspace', email.key)]: draft('other@acme.com')
		};
		expect(dirtyDraft(drafts, email, 'user')).toBeUndefined();
		expect(dirtyDraft(drafts, email, 'workspace')).toBeDefined();
		expect(pendingSettingWrites([email], drafts)).toEqual([{ key: email.key, scope: 'workspace', value: 'other@acme.com' }]);
	});

	it('writes a removal for a cleared value and nothing for an untouched one', () => {
		const url = field('robert.jiraBaseUrl', { workspace: 'https://a.atlassian.net' });
		const interval = field('robert.refreshInterval', {}, { type: 'number' });
		const drafts: SettingDrafts = {
			[draftKey('workspace', url.key)]: draft(''),
			[draftKey('workspace', interval.key)]: draft('  ')
		};
		expect(pendingSettingWrites([url, interval], drafts)).toEqual([{ key: url.key, scope: 'workspace', value: null }]);
	});

	it('applies drafts to the field values', () => {
		const provider = field('robert.provider', { user: 'jira' });
		const drafts: SettingDrafts = { [draftKey('workspace', provider.key)]: draft('rally') };
		expect(withDrafts(provider, drafts).values).toEqual({ user: 'jira', workspace: 'rally' });
		expect(withDrafts(provider, { [draftKey('user', provider.key)]: draft(null) }).values.user).toBeUndefined();
		expect(effectiveValue(withDrafts(provider, drafts))).toBe('rally');
	});

	it('falls back to the environment variable, then the default', () => {
		expect(effectiveValue(field('k', {}, { env: { name: 'ROBERT_K', isSet: true, value: 'env' }, defaultValue: 'def' }))).toBe('env');
		expect(effectiveValue(field('k', {}, { defaultValue: 'def' }))).toBe('def');
	});

	it('describes the connection a credential will be stored for', () => {
		const fields = [field('robert.jiraBaseUrl', { user: 'https://a.atlassian.net' }), field('robert.jiraEmail', { user: 'me@acme.com' }), field('robert.rallyInstance', {})];
		expect(pendingConnection('jira', fields, {})).toBeUndefined();
		expect(pendingConnection('jira', fields, { [draftKey('workspace', 'robert.jiraEmail')]: draft('you@acme.com') })).toEqual({ label: 'https://a.atlassian.net · you@acme.com', complete: true });
		expect(pendingConnection('jira', fields, { [draftKey('user', 'robert.jiraEmail')]: draft('') })).toMatchObject({ complete: false, label: 'https://a.atlassian.net' });
		expect(pendingConnection('rally', fields, { [draftKey('user', 'robert.rallyInstance')]: draft('https://rally1.rallydev.com') })).toEqual({ label: 'https://rally1.rallydev.com', complete: true });
	});
});
