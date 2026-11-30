import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../ErrorHandler', () => ({
	ErrorHandler: { getInstance: vi.fn(() => ({ logInfo: vi.fn(), logDebug: vi.fn(), logWarning: vi.fn() })) }
}));

import { applyProjectOrder, customColorsFor, initProjectPresentation, orderedProjects, resetProjectPresentationForTests, saveProjectPresentation } from './projectPresentation';

function memento(initial: Record<string, unknown> = {}) {
	const store = { ...initial };
	return {
		store,
		get: <T>(key: string) => store[key] as T | undefined,
		update: vi.fn(async (key: string, value: unknown) => {
			store[key] = value;
		})
	};
}

describe('applyProjectOrder', () => {
	it('keeps the setting order when nothing was saved', () => {
		expect(applyProjectOrder(['A', 'B', 'C'], undefined)).toEqual(['A', 'B', 'C']);
	});

	it('follows the saved order, drops unknown names and appends new ones', () => {
		expect(applyProjectOrder(['A', 'B', 'C', 'D'], ['C', 'A', 'gone', 'A'])).toEqual(['C', 'A', 'B', 'D']);
	});
});

describe('project presentation', () => {
	beforeEach(() => resetProjectPresentationForTests());

	it('restores a saved order and ignores invalid entries', () => {
		initProjectPresentation(memento({ 'robert.projectOrder': { jira: ['B', 'A', 3], rally: 'nope' } }));
		expect(orderedProjects('jira', ['A', 'B', 'C'])).toEqual(['B', 'A', 'C']);
		expect(orderedProjects('rally', ['A', 'B'])).toEqual(['A', 'B']);
	});

	it('saves the order and the custom colours of the active provider only', async () => {
		const storage = memento({ 'robert.projectCustomColors': { 'rally:Team A': '#abcdef', 'jira:OLD': '#111111' } });
		initProjectPresentation(storage);
		await saveProjectPresentation('jira', ['A', 'B'], ['B', 'A', 'Z'], { B: '#FF00AA', A: 'nope', B_ignored: '#123456' });
		expect(orderedProjects('jira', ['A', 'B'])).toEqual(['B', 'A']);
		expect(customColorsFor('jira', ['A', 'B'])).toEqual({ B: '#ff00aa' });
		expect(customColorsFor('rally', ['Team A'])).toEqual({ 'Team A': '#abcdef' });
		expect(storage.store['robert.projectCustomColors']).toEqual({ 'rally:Team A': '#abcdef', 'jira:B': '#ff00aa' });
	});

	it('clears a custom colour when the value is empty and leaves the order when it is not a list', async () => {
		const storage = memento();
		initProjectPresentation(storage);
		await saveProjectPresentation('jira', ['A', 'B'], ['B', 'A'], { A: '#123456' });
		await saveProjectPresentation('jira', ['A', 'B'], 'nope', { A: null });
		expect(orderedProjects('jira', ['A', 'B'])).toEqual(['B', 'A']);
		expect(customColorsFor('jira', ['A', 'B'])).toEqual({});
	});

	it('expands a short hex and drops an alpha channel', async () => {
		initProjectPresentation(memento());
		await saveProjectPresentation('jira', ['A', 'B'], ['A', 'B'], { A: '#abc', B: '#11223344' });
		expect(customColorsFor('jira', ['A', 'B'])).toEqual({ A: '#aabbcc', B: '#112233' });
	});
});
