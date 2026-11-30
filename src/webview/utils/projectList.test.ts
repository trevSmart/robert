import { describe, expect, it } from 'vitest';
import { parseProjectList } from './projectList';

describe('parseProjectList', () => {
	it('splits on commas, trims and drops blanks', () => {
		expect(parseProjectList(' DSS, ABC ,, Team A ')).toEqual(['DSS', 'ABC', 'Team A']);
	});

	it('keeps the first of duplicates, ignoring case', () => {
		expect(parseProjectList('DSS, dss, ABC')).toEqual(['DSS', 'ABC']);
	});

	it('reads anything but a string as no projects', () => {
		expect(parseProjectList(undefined)).toEqual([]);
		expect(parseProjectList(null)).toEqual([]);
		expect(parseProjectList('')).toEqual([]);
	});
});
