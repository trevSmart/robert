/**
 * How every sprint selector lists its sprints.
 *
 * Current sprints (today inside the sprint; with several projects there can be several) come
 * first, in a section of their own. The rest follow under a heading that says what they are.
 * Both sections are sorted by start date, newest first, like the Sprints table.
 */

export interface DatedIteration {
	objectId: string;
	name: string;
	startDate: string;
	endDate: string;
}

export const CURRENT_SECTION = 'Current';

function day(date: string | null | undefined): Date | null {
	if (!date) return null;
	const value = new Date(date);
	if (Number.isNaN(value.getTime())) return null;
	value.setHours(0, 0, 0, 0);
	return value;
}

function startOfDay(now: Date): Date {
	const today = new Date(now);
	today.setHours(0, 0, 0, 0);
	return today;
}

/** Same rule as `findCurrentIteration` (webview) and `findTargetIteration` (host). */
export function isIterationActive(iteration: Pick<DatedIteration, 'startDate' | 'endDate'>, today: Date): boolean {
	const start = day(iteration.startDate);
	const end = day(iteration.endDate);
	if (start && end) return today >= start && today <= end;
	if (start) return today >= start;
	if (end) return today <= end;
	return false;
}

/** Newest start first; sprints without a start date go last, in their original order. */
export function sortByStartDesc<T extends Pick<DatedIteration, 'startDate'>>(iterations: T[]): T[] {
	const time = (iteration: T) => day(iteration.startDate)?.getTime() ?? Number.NEGATIVE_INFINITY;
	return iterations
		.map((iteration, index) => ({ iteration, index }))
		.sort((a, b) => time(b.iteration) - time(a.iteration) || a.index - b.index)
		.map(({ iteration }) => iteration);
}

export interface SprintSections<T> {
	current: T[];
	others: T[];
	/** Heading of `others`: what they are ("Upcoming", "Past", or both). */
	othersHeading: string;
}

export function sprintSections<T extends DatedIteration>(iterations: T[], now: Date = new Date()): SprintSections<T> {
	const today = startOfDay(now);
	const sorted = sortByStartDesc(iterations);
	const current = sorted.filter(iteration => isIterationActive(iteration, today));
	const others = sorted.filter(iteration => !isIterationActive(iteration, today));

	const upcoming = others.some(iteration => {
		const start = day(iteration.startDate);
		return Boolean(start && start > today);
	});
	const past = others.some(iteration => {
		const start = day(iteration.startDate);
		return !start || start <= today;
	});
	const othersHeading = upcoming && past ? 'Upcoming and past' : upcoming ? 'Upcoming' : 'Past';

	return { current, others, othersHeading };
}
