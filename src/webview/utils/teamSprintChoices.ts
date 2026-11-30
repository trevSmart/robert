/**
 * Sprints offered by the Team view's sprint selector.
 *
 * With several projects in scope there is one current sprint per project (Rally), or several
 * overlapping Jira sprints, so "current" is not a single sprint. Every active sprint is offered as
 * a current one; the default one (`primary`, the sprint the host resolves for "current") goes
 * first. Past sprints follow, most recent first.
 */

export interface DatedIteration {
	objectId: string;
	name: string;
	startDate: string;
	endDate: string;
}

function day(date: string): Date | null {
	if (!date) return null;
	const value = new Date(date);
	if (Number.isNaN(value.getTime())) return null;
	value.setHours(0, 0, 0, 0);
	return value;
}

/** Same rule as `findCurrentIteration` (webview) and `findTargetIteration` (host). */
export function isIterationActive(iteration: DatedIteration, today: Date): boolean {
	const start = day(iteration.startDate);
	const end = day(iteration.endDate);
	if (start && end) return today >= start && today <= end;
	if (start) return today >= start;
	if (end) return today <= end;
	return false;
}

export interface TeamSprintChoices<T extends DatedIteration> {
	/** Active sprints; the primary one first. */
	current: T[];
	/** Ended sprints, most recent first. */
	past: T[];
}

export function teamSprintChoices<T extends DatedIteration>(iterations: T[], primary: T | null, now: Date = new Date(), pastLimit = 12): TeamSprintChoices<T> {
	const today = new Date(now);
	today.setHours(0, 0, 0, 0);

	const active = iterations.filter(iteration => isIterationActive(iteration, today));
	const primaryId = primary?.objectId;
	const current = primary ? [primary, ...active.filter(iteration => iteration.objectId !== primaryId)] : active;
	const currentIds = new Set(current.map(iteration => iteration.objectId));

	const past = iterations
		.filter(iteration => {
			if (currentIds.has(iteration.objectId)) return false;
			const end = day(iteration.endDate);
			return Boolean(end && end < today);
		})
		.sort((a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime())
		.slice(0, pastLimit);

	return { current, past };
}
