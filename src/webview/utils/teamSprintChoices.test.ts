import { describe, it, expect } from 'vitest';
import { teamSprintChoices } from './teamSprintChoices';

const NOW = new Date('2026-11-30T12:00:00');

const sprint = (objectId: string, name: string, startDate: string, endDate: string) => ({ objectId, name, startDate, endDate });

describe('teamSprintChoices', () => {
	const cc95 = sprint('1', 'Sprint 95', '2026-11-24', '2026-12-07');
	const hdt38 = sprint('2', 'Sprint 38', '2026-11-20', '2026-12-03');
	const cc94 = sprint('3', 'Sprint 94', '2026-11-10', '2026-11-23');
	const hdt37 = sprint('4', 'Sprint 37', '2026-11-06', '2026-11-19');
	const future = sprint('5', 'Sprint 96', '2026-12-08', '2026-12-21');

	it('offers every active sprint as current, the primary one first', () => {
		const { current } = teamSprintChoices([future, cc95, hdt38, cc94, hdt37], hdt38, NOW);
		expect(current.map(s => s.objectId)).toEqual(['2', '1']);
	});

	it('keeps active sprints out of the past ones and leaves future sprints out', () => {
		const { past } = teamSprintChoices([future, cc95, hdt38, cc94, hdt37], cc95, NOW);
		expect(past.map(s => s.objectId)).toEqual(['3', '4']);
	});

	it('does not drop a past sprint that shares its name with a current one', () => {
		const otherProjectSprint95 = sprint('6', 'Sprint 95', '2026-10-01', '2026-10-14');
		const { current, past } = teamSprintChoices([cc95, otherProjectSprint95], cc95, NOW);
		expect(current.map(s => s.objectId)).toEqual(['1']);
		expect(past.map(s => s.objectId)).toEqual(['6']);
	});

	it('works without a primary sprint', () => {
		expect(teamSprintChoices([cc95, cc94], null, NOW).current.map(s => s.objectId)).toEqual(['1']);
		expect(teamSprintChoices([cc94], null, NOW).current).toEqual([]);
	});
});
