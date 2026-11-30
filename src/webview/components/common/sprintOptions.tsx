import type { SelectOption } from './Select';
import { sprintOptionTitle, sprintProjectMarkers } from './ProjectChip';
import { iterationsSpanSeveralProjects, type ProjectGroupable } from '../../utils/iterationGroups';
import { CURRENT_SECTION, sprintSections, type DatedIteration } from '../../utils/sprintSections';
import { getSoleProject } from '../../utils/projectsInView';

export type SprintLike = DatedIteration & ProjectGroupable;

interface SprintSelectOptionsConfig<T> {
	/** Value of the option of a sprint (its id, its ref, or a sentinel such as 'current'). */
	value: (iteration: T) => string;
	now?: Date;
}

/**
 * Options of a sprint selector, the same in every one: the current sprints first under
 * "Current", then the rest under a heading that says what they are, each section newest first.
 * With several projects in view (not just one picked in the navigation bar) every sprint carries
 * its project's marker. A current sprint
 * reads "Sprint 95 (current)" in the trigger once picked.
 *
 * Options that are not sprints ("All sprints", "Next Sprint") go before these, outside any
 * section; the Select draws the divider between them.
 */
export function sprintSelectOptions<T extends SprintLike>(iterations: T[], { value, now }: SprintSelectOptionsConfig<T>): SelectOption[] {
	const showProjects = getSoleProject() === null && iterationsSpanSeveralProjects(iterations);
	const { current, others, othersHeading } = sprintSections(iterations, now);
	const option = (iteration: T, section: string, selectedLabel?: string): SelectOption => ({
		value: value(iteration),
		label: iteration.name,
		selectedLabel,
		section,
		title: sprintOptionTitle(iteration.name, iteration, showProjects),
		leading: sprintProjectMarkers(iteration, showProjects)
	});
	return [...current.map(iteration => option(iteration, CURRENT_SECTION, `${iteration.name} (current)`)), ...others.map(iteration => option(iteration, othersHeading))];
}
