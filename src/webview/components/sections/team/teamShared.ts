/** One sprint of a member's assigned-hours history (`memberHoursHistoryLoaded`). */
export interface SprintHoursPoint {
	iterationName: string;
	totalHours: number;
	completedHours: number;
	sprintTotalHours: number;
	userStoriesCount: number;
}

/** Colour of a completion percentage: red < 25 ≤ yellow < 50 ≤ orange < 75 ≤ green. */
export function progressColor(pct: number): string {
	if (pct >= 75) return 'var(--vscode-charts-green, #4caf50)';
	if (pct >= 50) return 'var(--vscode-charts-orange, #ff9800)';
	if (pct >= 25) return 'var(--vscode-charts-yellow, #ffc107)';
	return 'var(--vscode-charts-red, #f44336)';
}

/** The two layouts of the Team view: the compact avatar grid or the larger cards with each member's details. */
export type TeamViewMode = 'compact' | 'detailed';

export function isTeamViewMode(value: unknown): value is TeamViewMode {
	return value === 'compact' || value === 'detailed';
}
