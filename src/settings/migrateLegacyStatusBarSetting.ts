import * as vscode from 'vscode';
import type { StatusBarMode } from './statusBarMode';

const SECTION = 'robert';

type Level = 'workspace' | 'user';

interface InspectedValues {
	workspaceValue?: unknown;
	globalValue?: unknown;
	workspaceFolderValue?: unknown;
}

function targetFor(level: Level): vscode.ConfigurationTarget {
	return level === 'workspace' ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;
}

function legacyAtLevel(inspected: InspectedValues, level: Level): boolean | undefined {
	const value = level === 'workspace' ? inspected.workspaceValue : inspected.globalValue;
	return typeof value === 'boolean' ? value : undefined;
}

function statusBarAtLevel(inspected: InspectedValues, level: Level): boolean {
	const value = level === 'workspace' ? inspected.workspaceValue : inspected.globalValue;
	return typeof value === 'string' && value.trim() !== '';
}

/** One-time migration from `robert.statusBarShowSprintDaysLeft` to `robert.statusBar`. */
export async function migrateLegacyStatusBarSetting(): Promise<void> {
	const config = vscode.workspace.getConfiguration(SECTION);
	const legacy = (config.inspect<boolean>('statusBarShowSprintDaysLeft') ?? {}) as InspectedValues;
	const current = (config.inspect<string>('statusBar') ?? {}) as InspectedValues;

	const migrateLevel = async (level: Level): Promise<void> => {
		const showSprint = legacyAtLevel(legacy, level);
		if (showSprint === undefined) {
			return;
		}
		if (!statusBarAtLevel(current, level) && showSprint === false) {
			const mode: StatusBarMode = 'Simple';
			await config.update('statusBar', mode, targetFor(level));
		}
		await config.update('statusBarShowSprintDaysLeft', undefined, targetFor(level));
	};

	await migrateLevel('user');
	if (vscode.workspace.workspaceFolders?.length) {
		await migrateLevel('workspace');
	}
}
