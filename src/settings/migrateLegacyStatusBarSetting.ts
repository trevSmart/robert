import * as vscode from 'vscode';
import type { StatusBarMode } from './statusBarMode';

const SECTION = 'robert';

type Level = 'workspace' | 'user';

interface InspectedValues {
	workspaceValue?: unknown;
	globalValue?: unknown;
}

function targetFor(level: Level): vscode.ConfigurationTarget {
	return level === 'workspace' ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
}

function legacyAtLevel(inspected: InspectedValues, level: Level): boolean | undefined {
	const value = level === 'workspace' ? inspected.workspaceValue : inspected.globalValue;
	return typeof value === 'boolean' ? value : undefined;
}

function stringAtLevel(inspected: InspectedValues, level: Level): string | undefined {
	const value = level === 'workspace' ? inspected.workspaceValue : inspected.globalValue;
	return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

async function clearIfPresent(config: vscode.WorkspaceConfiguration, key: string, level: Level): Promise<void> {
	try {
		await config.update(key, undefined, targetFor(level));
	} catch {
		// Dropping a removed manifest key can fail when the host manifest is stale; the value is ignored at runtime.
	}
}

/** One-time migration from legacy status bar settings to `robert.statusBarMode`. */
export async function migrateLegacyStatusBarSetting(): Promise<void> {
	const config = vscode.workspace.getConfiguration(SECTION);
	const legacy = (config.inspect<boolean>('statusBarShowSprintDaysLeft') ?? {}) as InspectedValues;
	const mistaken = (config.inspect<string>('statusBar') ?? {}) as InspectedValues;
	const current = (config.inspect<string>('statusBarMode') ?? {}) as InspectedValues;

	const migrateLevel = async (level: Level): Promise<void> => {
		const showSprint = legacyAtLevel(legacy, level);
		const wrongKeyValue = stringAtLevel(mistaken, level);
		const hasMode = stringAtLevel(current, level) !== undefined;

		if (!hasMode && wrongKeyValue) {
			await config.update('statusBarMode', wrongKeyValue as StatusBarMode, targetFor(level));
		} else if (!hasMode && showSprint === false) {
			const mode: StatusBarMode = 'Simple';
			await config.update('statusBarMode', mode, targetFor(level));
		}

		await clearIfPresent(config, 'statusBar', level);
		await clearIfPresent(config, 'statusBarShowSprintDaysLeft', level);
	};

	await migrateLevel('user');
	if (vscode.workspace.workspaceFolders?.length) {
		await migrateLevel('workspace');
	}
}
