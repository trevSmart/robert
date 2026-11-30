import { describe, expect, it } from 'vitest';
import { pickStatusBarSprint } from './statusBarSprint';

const NOW = new Date('2026-11-30T15:00:00');

const iteration = (name: string, startDate: string, endDate: string) => ({ name, startDate, endDate });

describe('pickStatusBarSprint', () => {
	it('picks the active sprint whose cutoff is soonest, even when a later one is listed first', () => {
		const sprint95 = iteration('Sprint 95', '2026-11-12', '2026-12-22');
		const sprintEndingSoon = iteration('Sprint 40', '2026-10-20', '2026-12-03');

		expect(pickStatusBarSprint([sprint95, sprintEndingSoon], NOW)).toBe(sprintEndingSoon);
	});

	it('keeps a sprint ahead of an iteration that ends sooner but is not a sprint', () => {
		const sprint95 = iteration('Sprint 95', '2026-11-12', '2026-12-22');
		const release = iteration('PI 2026', '2026-11-01', '2026-12-01');

		expect(pickStatusBarSprint([release, sprint95], NOW)).toBe(sprint95);
	});

	it('falls back to the soonest cutoff when no active iteration is named as a sprint', () => {
		const later = iteration('Release A', '2026-11-01', '2026-12-20');
		const sooner = iteration('Release B', '2026-11-01', '2026-12-04');

		expect(pickStatusBarSprint([later, sooner], NOW)).toBe(sooner);
	});

	it('ignores sprints that are not running today', () => {
		const past = iteration('Sprint 94', '2026-10-03', '2026-11-11');
		const future = iteration('Sprint 96', '2026-12-23', '2027-01-05');
		const current = iteration('Sprint 95', '2026-11-12', '2026-12-22');

		expect(pickStatusBarSprint([past, future, current], NOW)).toBe(current);
	});

	it('returns undefined when nothing is active', () => {
		expect(pickStatusBarSprint([iteration('Sprint 94', '2026-10-03', '2026-11-11')], NOW)).toBeUndefined();
	});
});
