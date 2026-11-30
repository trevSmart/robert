/**
 * Groups sprints by project for the calendar legend.
 *
 * A sprint belongs to the projects in `projects` (Jira, where a sprint can span several) or to its
 * `project` (Rally). Sprints shared by the same set of projects form one group, so a sprint is
 * listed once; its header shows every project of the set. Groups keep the order of their first
 * sprint, and sprints keep their order inside each group.
 */
export interface ProjectGroupable {
	project?: string | null;
	projects?: string[];
}

export interface IterationGroup<T> {
	/** Projects of the group, sorted; empty for sprints without a project. */
	projects: string[];
	/** Stable key: the projects joined with "|". */
	key: string;
	iterations: T[];
}

export function iterationProjects(iteration: ProjectGroupable): string[] {
	const list = iteration.projects?.length ? iteration.projects : iteration.project ? [iteration.project] : [];
	return [...new Set(list)].sort((a, b) => a.localeCompare(b));
}

export function groupIterationsByProject<T extends ProjectGroupable>(iterations: T[]): IterationGroup<T>[] {
	const groups = new Map<string, IterationGroup<T>>();
	for (const iteration of iterations) {
		const projects = iterationProjects(iteration);
		const key = projects.join('|');
		let group = groups.get(key);
		if (!group) {
			group = { projects, key, iterations: [] };
			groups.set(key, group);
		}
		group.iterations.push(iteration);
	}
	return [...groups.values()];
}

/**
 * Whether a list of sprints spans more than one project. Sprint selectors mark each option with
 * its projects' markers only then: with a single project in view the marker would add nothing.
 */
export function iterationsSpanSeveralProjects(iterations: ProjectGroupable[]): boolean {
	const projects = new Set<string>();
	for (const iteration of iterations) {
		for (const project of iterationProjects(iteration)) {
			projects.add(project);
			if (projects.size > 1) return true;
		}
	}
	return false;
}
