import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('vscode', () => ({
	default: {},
	workspace: {},
	window: {},
	commands: {},
	Uri: {}
}));

import { TeamViewModeMessageHandler } from './TeamViewModeMessageHandler';

const STORAGE_KEY = 'robert.teamViewMode';

function createContext(globalSeed: Record<string, unknown> = {}) {
	const global = new Map<string, unknown>(Object.entries(globalSeed));
	return {
		globalState: {
			get: vi.fn((key: string) => global.get(key)),
			update: vi.fn(async (key: string, value: unknown) => {
				global.set(key, value);
			})
		},
		__global: global
	};
}

const errorHandler = { handleError: vi.fn(), logInfo: vi.fn(), logWarning: vi.fn() };

describe('TeamViewModeMessageHandler', () => {
	let webview: { postMessage: ReturnType<typeof vi.fn> };

	beforeEach(() => {
		webview = { postMessage: vi.fn() };
		vi.clearAllMocks();
	});

	it('defaults to the compact grid when nothing is stored', async () => {
		const handler = new TeamViewModeMessageHandler(errorHandler as any, createContext() as any);
		expect(await handler.handle('getTeamViewMode', webview as any, {})).toBe(true);
		expect(webview.postMessage).toHaveBeenCalledWith({ type: 'teamViewModeLoaded', mode: 'compact' });
	});

	it('ignores an unknown stored value', async () => {
		const handler = new TeamViewModeMessageHandler(errorHandler as any, createContext({ [STORAGE_KEY]: 'list' }) as any);
		await handler.handle('getTeamViewMode', webview as any, {});
		expect(webview.postMessage).toHaveBeenCalledWith({ type: 'teamViewModeLoaded', mode: 'compact' });
	});

	it('stores the chosen mode in globalState and returns it afterwards', async () => {
		const context = createContext();
		const handler = new TeamViewModeMessageHandler(errorHandler as any, context as any);

		expect(await handler.handle('setTeamViewMode', webview as any, { mode: 'detailed' })).toBe(true);
		expect(context.__global.get(STORAGE_KEY)).toBe('detailed');
		expect(errorHandler.logInfo).toHaveBeenCalledTimes(1);

		await handler.handle('getTeamViewMode', webview as any, {});
		expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'teamViewModeLoaded', mode: 'detailed' });
	});

	it('rejects unknown modes without touching the stored one', async () => {
		const context = createContext({ [STORAGE_KEY]: 'detailed' });
		const handler = new TeamViewModeMessageHandler(errorHandler as any, context as any);

		await handler.handle('setTeamViewMode', webview as any, { mode: 'huge' });
		expect(context.globalState.update).not.toHaveBeenCalled();
		expect(errorHandler.logWarning).toHaveBeenCalledTimes(1);
	});

	it('leaves other commands to the next handler', async () => {
		const handler = new TeamViewModeMessageHandler(errorHandler as any, createContext() as any);
		expect(await handler.handle('getPinnedIssueFields', webview as any, {})).toBe(false);
	});
});
