import { describe, expect, it } from 'vitest';
import { elapsedSprintPercent, workItemsProgress, type WorkItemProgressInput } from './iterationProgress';

const item = (partial: WorkItemProgressInput): WorkItemProgressInput => partial;

describe('elapsedSprintPercent', () => {
	const today = new Date(2026, 10, 15, 18, 30);

	it('is 0 before the sprint and 100 once the end date is reached', () => {
		expect(elapsedSprintPercent('2026-11-20T12:00:00', '2026-12-03T12:00:00', today)).toBe(0);
		expect(elapsedSprintPercent('2026-11-01T12:00:00', '2026-11-15T12:00:00', today)).toBe(100);
		expect(elapsedSprintPercent('2026-11-01T12:00:00', '2026-11-10T12:00:00', today)).toBe(100);
	});

	it('measures today against the start–end span', () => {
		expect(elapsedSprintPercent('2026-11-01T12:00:00', '2026-11-29T12:00:00', today)).toBe(50);
	});

	it('is 0 when the range is missing or empty', () => {
		expect(elapsedSprintPercent(null, '2026-11-29T12:00:00', today)).toBe(0);
		expect(elapsedSprintPercent('2026-11-20T12:00:00', '2026-11-20T12:00:00', today)).toBe(0);
		expect(elapsedSprintPercent('not-a-date', '2026-11-29T12:00:00', today)).toBe(0);
	});
});

describe('workItemsProgress', () => {
	it('is null when the sprint has no work items', () => {
		expect(workItemsProgress([])).toBeNull();
	});

	it('weights open items by remaining hours and counts done items in full', () => {
		const items = [item({ taskEstimateTotal: 10, toDo: 4, scheduleState: 'In-Progress' }), item({ taskEstimateTotal: 10, toDo: 10, scheduleState: 'Completed' }), item({ taskEstimateTotal: 5, toDo: 5, scheduleState: 'Defined' })];
		// 6h of the open item + 10h of the completed one, out of 25h.
		expect(workItemsProgress(items)).toBe(64);
	});

	it('does not treat a missing remaining estimate as finished work', () => {
		expect(workItemsProgress([item({ taskEstimateTotal: 8, toDo: null, scheduleState: 'In-Progress' })])).toBe(0);
		expect(workItemsProgress([item({ taskEstimateTotal: 8, scheduleState: 'Accepted' })])).toBe(100);
	});

	it('falls back to a done count when nothing is estimated', () => {
		const items = [item({ taskEstimateTotal: 0, scheduleState: 'Completed' }), item({ scheduleState: 'Defined' }), item({ scheduleState: 'Accepted' })];
		expect(workItemsProgress(items)).toBeCloseTo((2 / 3) * 100);
	});

	it('ignores unestimated items when the sprint has hours', () => {
		const items = [item({ taskEstimateTotal: 4, toDo: 0, scheduleState: 'In-Progress' }), item({ taskEstimateTotal: 0, scheduleState: 'Defined' })];
		expect(workItemsProgress(items)).toBe(100);
	});
});
