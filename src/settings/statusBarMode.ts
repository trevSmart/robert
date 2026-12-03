import type * as vscode from 'vscode';

/** Values of `robert.statusBarMode`. */
export const STATUS_BAR_MODES = ['Hide', 'Simple', 'With Sprint Days Left'] as const;
export type StatusBarMode = (typeof STATUS_BAR_MODES)[number];

const DEFAULT_MODE: StatusBarMode = 'With Sprint Days Left';

function isStatusBarMode(value: string): value is StatusBarMode {
	return (STATUS_BAR_MODES as readonly string[]).includes(value);
}

function legacyBooleanFromEnv(): boolean | undefined {
	const legacy = process.env.ROBERT_STATUS_BAR_SPRINT_DAYS;
	if (legacy === undefined || legacy.trim() === '') {
		return undefined;
	}
	const t = legacy.trim().toLowerCase();
	return t === 'true' || t === '1' || t === 'yes';
}

function fromLegacyBoolean(showSprintDays: boolean): StatusBarMode {
	return showSprintDays ? 'With Sprint Days Left' : 'Simple';
}

/**
 * Effective status bar mode for the VS Code extension.
 * Precedence: explicit `robert.statusBarMode` > legacy `robert.statusBar` > ROBERT_STATUS_BAR
 * > legacy ROBERT_STATUS_BAR_SPRINT_DAYS > legacy boolean `statusBarShowSprintDaysLeft` > default.
 */
export function resolveStatusBarMode(readExplicit: (config: vscode.WorkspaceConfiguration, key: string) => unknown, config: vscode.WorkspaceConfiguration): StatusBarMode {
	for (const configKey of ['statusBarMode', 'statusBar'] as const) {
		const raw = readExplicit(config, configKey);
		if (typeof raw === 'string' && raw.trim() !== '') {
			const trimmed = raw.trim();
			if (isStatusBarMode(trimmed)) {
				return trimmed;
			}
		}
	}

	const envRaw = process.env.ROBERT_STATUS_BAR;
	if (envRaw !== undefined && envRaw.trim() !== '') {
		const trimmed = envRaw.trim();
		if (isStatusBarMode(trimmed)) {
			return trimmed;
		}
	}

	const legacyEnv = legacyBooleanFromEnv();
	if (legacyEnv !== undefined) {
		return fromLegacyBoolean(legacyEnv);
	}

	const legacySetting = readExplicit(config, 'statusBarShowSprintDaysLeft');
	if (typeof legacySetting === 'boolean') {
		return fromLegacyBoolean(legacySetting);
	}

	return DEFAULT_MODE;
}
