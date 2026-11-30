import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../ErrorHandler', () => ({
	ErrorHandler: { getInstance: vi.fn(() => ({ logInfo: vi.fn(), logDebug: vi.fn(), logWarning: vi.fn() })) }
}));

import { getProjectColors, initProjectColors, nextPaletteIndex, PROJECT_PALETTE_SIZE, resetProjectColorsForTests } from './projectColors';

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

describe('nextPaletteIndex', () => {
	it('takes the lowest unused index', () => {
		expect(nextPaletteIndex([])).toBe(0);
		expect(nextPaletteIndex([0, 1, 3])).toBe(2);
	});

	it('reuses the least used index once the palette is full', () => {
		const full = Array.from({ length: PROJECT_PALETTE_SIZE }, (_, index) => index);
		expect(nextPaletteIndex([...full, 0, 1])).toBe(2);
	});
});

describe('getProjectColors', () => {
	beforeEach(() => resetProjectColorsForTests());

	it('assigns distinct colours to new projects in order and persists them', async () => {
		const storage = memento();
		initProjectColors(storage);
		expect(getProjectColors('jira', ['DSS', 'ABC', 'XYZ'])).toEqual({ DSS: 0, ABC: 1, XYZ: 2 });
		await Promise.resolve();
		expect(storage.store['robert.projectColors']).toEqual({ 'jira:DSS': 0, 'jira:ABC': 1, 'jira:XYZ': 2 });
	});

	it('keeps the stored colour across sessions, whatever the setting order', () => {
		initProjectColors(memento({ 'robert.projectColors': { 'jira:ABC': 5 } }));
		expect(getProjectColors('jira', ['DSS', 'ABC'])).toEqual({ DSS: 0, ABC: 5 });
	});

	it('does not move a colour when a project is removed and another added', () => {
		const storage = memento();
		initProjectColors(storage);
		getProjectColors('jira', ['DSS', 'ABC']);
		expect(getProjectColors('jira', ['ABC', 'NEW'])).toEqual({ ABC: 1, NEW: 2 });
	});

	it('keeps Jira and Rally assignments apart', () => {
		initProjectColors(memento());
		getProjectColors('jira', ['DSS']);
		expect(getProjectColors('rally', ['Team A'])).toEqual({ 'Team A': 0 });
	});

	it('ignores invalid stored values and writes nothing when nothing is new', () => {
		const storage = memento({ 'robert.projectColors': { 'jira:DSS': 3, 'jira:BAD': 99 } });
		initProjectColors(storage);
		expect(getProjectColors('jira', ['DSS'])).toEqual({ DSS: 3 });
		expect(storage.update).not.toHaveBeenCalled();
	});
});
