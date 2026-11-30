export interface StatusBarIteration {
	name: string;
	startDate?: string | null;
	endDate?: string | null;
}

function startOfDay(date: Date): Date {
	const day = new Date(date);
	day.setHours(0, 0, 0, 0);
	return day;
}

function parseDay(date: string | null | undefined): Date | null {
	if (!date) return null;
	const value = new Date(date);
	if (Number.isNaN(value.getTime())) return null;
	value.setHours(0, 0, 0, 0);
	return value;
}

function isActiveOn(iteration: StatusBarIteration, today: Date): boolean {
	const start = parseDay(iteration.startDate);
	const end = parseDay(iteration.endDate);
	if (start && end) return today >= start && today <= end;
	if (start) return today >= start;
	if (end) return today <= end;
	return false;
}

function isSprintName(name: string): boolean {
	return name.toLowerCase().includes('sprint');
}

/**
 * Sprint shown in the status bar.
 * Among iterations running today, prefer those whose name contains "sprint",
 * then the one whose end date (cutoff) is soonest. Same-day cutoffs keep list order.
 */
export function pickStatusBarSprint<T extends StatusBarIteration>(iterations: T[], now: Date = new Date()): T | undefined {
	const today = startOfDay(now);
	const active = iterations.filter(iteration => isActiveOn(iteration, today));
	if (active.length === 0) return undefined;

	const namedSprints = active.filter(iteration => isSprintName(iteration.name));
	const pool = namedSprints.length > 0 ? namedSprints : active;

	return pool
		.map((iteration, index) => ({ iteration, index }))
		.sort((a, b) => {
			const endA = parseDay(a.iteration.endDate)?.getTime() ?? Number.POSITIVE_INFINITY;
			const endB = parseDay(b.iteration.endDate)?.getTime() ?? Number.POSITIVE_INFINITY;
			return endA - endB || a.index - b.index;
		})[0]?.iteration;
}
