/**
 * Legend meters for a sprint: how much of its date range has passed, and how far its work items are.
 */

const DONE_STATES = new Set(['completed', 'accepted', 'done']);

export interface WorkItemProgressInput {
	taskEstimateTotal?: number | null;
	toDo?: number | null;
	scheduleState?: string | null;
}

function clampPercent(value: number): number {
	return Math.max(0, Math.min(100, value));
}

function isDone(state: string | null | undefined): boolean {
	return DONE_STATES.has((state ?? '').toLowerCase());
}

/** Share of the start–end span that has elapsed by `today` (0 before the start, 100 on or after the end). */
export function elapsedSprintPercent(startDate: string | null | undefined, endDate: string | null | undefined, today: Date): number {
	const startDateObj = startDate ? new Date(startDate) : null;
	const endDateObj = endDate ? new Date(endDate) : null;
	if (!startDateObj || !endDateObj || Number.isNaN(startDateObj.getTime()) || Number.isNaN(endDateObj.getTime())) return 0;

	const start = new Date(startDateObj.getFullYear(), startDateObj.getMonth(), startDateObj.getDate()).getTime();
	const end = new Date(endDateObj.getFullYear(), endDateObj.getMonth(), endDateObj.getDate()).getTime();
	if (end <= start) return 0;

	const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
	return clampPercent(((todayStart - start) / (end - start)) * 100);
}

/**
 * Progress of a sprint's work items, weighted by estimated hours.
 * A done item (Completed / Accepted) counts in full. An open item counts `estimate − toDo`.
 * Items without an estimate fall back to a done/not-done count, and only when nothing in the
 * sprint has hours. Returns null when the sprint has no work items.
 */
export function workItemsProgress(items: WorkItemProgressInput[]): number | null {
	if (items.length === 0) return null;

	let doneHours = 0;
	let totalHours = 0;
	for (const item of items) {
		const estimate = item.taskEstimateTotal ?? 0;
		if (estimate <= 0) continue;
		totalHours += estimate;
		if (isDone(item.scheduleState)) {
			doneHours += estimate;
			continue;
		}
		// A missing remaining estimate is "not started", not "fully done".
		const remaining = item.toDo == null ? estimate : Math.max(0, item.toDo);
		doneHours += Math.max(0, estimate - remaining);
	}

	if (totalHours > 0) return clampPercent((doneHours / totalHours) * 100);

	const doneCount = items.filter(item => isDone(item.scheduleState)).length;
	return clampPercent((doneCount / items.length) * 100);
}
