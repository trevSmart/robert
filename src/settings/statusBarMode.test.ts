import { afterEach, describe, expect, it } from 'vitest';
import { resolveStatusBarMode } from './statusBarMode';

function stubConfig(): import('vscode').WorkspaceConfiguration {
	return {} as import('vscode').WorkspaceConfiguration;
}

function readExplicit(values: Record<string, unknown>) {
	return (_config: import('vscode').WorkspaceConfiguration, key: string) => values[key];
}

describe('resolveStatusBarMode', () => {
	const envBackup = { ...process.env };

	afterEach(() => {
		process.env = { ...envBackup };
	});

	it('uses explicit robert.statusBar when set', () => {
		expect(resolveStatusBarMode(readExplicit({ statusBar: 'Hide' }), stubConfig())).toBe('Hide');
		expect(resolveStatusBarMode(readExplicit({ statusBar: 'Simple' }), stubConfig())).toBe('Simple');
	});

	it('maps legacy boolean setting false to Simple', () => {
		expect(resolveStatusBarMode(readExplicit({ statusBarShowSprintDaysLeft: false }), stubConfig())).toBe('Simple');
	});

	it('maps legacy env ROBERT_STATUS_BAR_SPRINT_DAYS', () => {
		process.env.ROBERT_STATUS_BAR_SPRINT_DAYS = 'false';
		expect(resolveStatusBarMode(readExplicit({}), stubConfig())).toBe('Simple');
		delete process.env.ROBERT_STATUS_BAR_SPRINT_DAYS;
		process.env.ROBERT_STATUS_BAR_SPRINT_DAYS = 'yes';
		expect(resolveStatusBarMode(readExplicit({}), stubConfig())).toBe('With Sprint Days Left');
	});

	it('prefers ROBERT_STATUS_BAR over legacy env', () => {
		process.env.ROBERT_STATUS_BAR = 'Hide';
		process.env.ROBERT_STATUS_BAR_SPRINT_DAYS = 'true';
		expect(resolveStatusBarMode(readExplicit({}), stubConfig())).toBe('Hide');
	});

	it('defaults to With Sprint Days Left', () => {
		expect(resolveStatusBarMode(readExplicit({}), stubConfig())).toBe('With Sprint Days Left');
	});
});
