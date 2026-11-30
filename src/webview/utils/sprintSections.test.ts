import { describe, it, expect } from 'vitest';
import { sortByStartDesc, sprintSections } from './sprintSections';

const NOW = new Date('2026-11-30T12:00:00');
const sprint = (objectId: string, startDate: string, endDate: string) => ({ objectId, name: `Sprint ${objectId}`, startDate, endDate });

describe('sortByStartDesc', () => {
	it('puts the newest start first and sprints without a start last', () => {
		const list = [sprint('a', '2026-10-01', '2026-10-14'), sprint('b', '', ''), sprint('c', '2026-11-24', '2026-12-07'), sprint('d', '2026-11-10', '2026-11-23')];
		expect(sortByStartDesc(list).map(s => s.objectId)).toEqual(['c', 'd', 'a', 'b']);
	});
});

describe('sprintSections', () => {
	const cc96 = sprint('cc96', '2026-12-23', '2027-01-05');
	const cc95 = sprint('cc95', '2026-11-12', '2026-12-22');
	const hdt39 = sprint('hdt39', '2026-11-12', '2026-12-22');
	const grr36 = sprint('grr36', '2026-11-20', '2026-12-03');
	const cc94 = sprint('cc94', '2026-10-03', '2026-11-11');
	const hdt38 = sprint('hdt38', '2026-10-03', '2026-11-11');

	it('lists every current sprint first, then the rest, both newest first', () => {
		const { current, others } = sprintSections([cc94, cc95, hdt38, cc96, hdt39, grr36], NOW);
		expect(current.map(s => s.objectId)).toEqual(['grr36', 'cc95', 'hdt39']);
		expect(others.map(s => s.objectId)).toEqual(['cc96', 'cc94', 'hdt38']);
	});

	it('names the other section after what it holds', () => {
		expect(sprintSections([cc95, cc96, cc94], NOW).othersHeading).toBe('Upcoming and past');
		expect(sprintSections([cc95, cc94], NOW).othersHeading).toBe('Past');
		expect(sprintSections([cc95, cc96], NOW).othersHeading).toBe('Upcoming');
	});

	it('has no current section when no sprint is running', () => {
		expect(sprintSections([cc94, cc96], NOW).current).toEqual([]);
	});
});
