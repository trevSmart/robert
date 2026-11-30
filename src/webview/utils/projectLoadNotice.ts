import type { ProjectScope } from '../components/common/ProjectScopeSelector';
import { PROJECT_SEARCH_THRESHOLD, resolvedProjects } from './projectScopeSelection';

/** `site`: the Jira site list is still paging. `data`: sprints are loading for a known set. */
export type ProjectLoadPhase = 'site' | 'data';

export interface ProjectLoadProject {
	key: string;
	name?: string;
}

/** What the loading view is waiting on. */
export interface ProjectLoadNotice {
	phase: ProjectLoadPhase;
	projects: ProjectLoadProject[];
	/** False while more site projects may still arrive. */
	listComplete: boolean;
	/** Units already retrieved in the current step (projects, then issues). */
	done: number;
	/** Units expected in the current step. `0` means the total is not known yet. */
	total: number;
}

export interface ProjectLoadCopy {
	title: string;
	body: string;
}

function readCount(value: unknown): number {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function readProjects(projects: unknown): ProjectLoadProject[] {
	if (!Array.isArray(projects)) return [];
	return projects.flatMap(item => {
		if (!item || typeof item !== 'object') return [];
		const record = item as { key?: unknown; name?: unknown };
		if (typeof record.key !== 'string' || !record.key.trim()) return [];
		const name = typeof record.name === 'string' && record.name && record.name !== record.key ? record.name : undefined;
		return [name ? { key: record.key, name } : { key: record.key }];
	});
}

/** Reads a `projectDataLoading` payload. Unknown shapes become an empty data-phase notice. */
export function readProjectLoadMessage(message: { phase?: unknown; projects?: unknown; listComplete?: unknown; done?: unknown; total?: unknown }): ProjectLoadNotice {
	return {
		phase: message.phase === 'site' ? 'site' : 'data',
		projects: readProjects(message.projects),
		listComplete: Boolean(message.listComplete),
		done: readCount(message.done),
		total: readCount(message.total)
	};
}

/**
 * Applies one loading message on top of the notice already on screen.
 * A progress tick can omit the project list, and a project page can omit the bar, so neither wipes the other.
 */
export function applyProjectLoadMessage(previous: ProjectLoadNotice | null, message: { phase?: unknown; projects?: unknown; listComplete?: unknown; done?: unknown; total?: unknown }): ProjectLoadNotice {
	const read = readProjectLoadMessage(message);
	return {
		phase: message.phase === 'site' || message.phase === 'data' ? read.phase : (previous?.phase ?? 'data'),
		projects: Array.isArray(message.projects) ? read.projects : (previous?.projects ?? []),
		listComplete: message.listComplete === undefined ? (previous?.listComplete ?? false) : read.listComplete,
		done: message.done === undefined ? (previous?.done ?? 0) : read.done,
		total: message.total === undefined ? (previous?.total ?? 0) : read.total
	};
}

/** Fraction of the current step, or 0 while the total is unknown. */
export function loadProgressRatio(done: number, total: number): number {
	if (!(total > 0)) return 0;
	return Math.min(1, Math.max(0, done / total));
}

/** Projects the current scope will query, with a display name when one is known. */
export function projectsBeingLoaded(scope: Pick<ProjectScope, 'projects' | 'active' | 'names'>): ProjectLoadProject[] {
	return resolvedProjects(scope).map(key => {
		const name = scope.names?.[key];
		return name && name !== key ? { key, name } : { key };
	});
}

/**
 * Sentence for the view shown while project data is on its way.
 * Many projects get an explicit note: that is the load that takes long enough to need the view.
 */
export function projectLoadCopy(notice: ProjectLoadNotice): ProjectLoadCopy {
	const count = notice.projects.length;
	if (notice.phase === 'site' || !notice.listComplete) {
		const found = notice.total > 0 ? Math.min(notice.done, notice.total) : count;
		const body =
			notice.total > 0
				? `Found ${found} of ${notice.total} ${notice.total === 1 ? 'project' : 'projects'}.`
				: found === 0
					? 'Looking up the projects on this Jira site. Their sprints load at the same time.'
					: `Found ${found} ${found === 1 ? 'project' : 'projects'} so far. Their sprints load at the same time.`;
		return {
			title: 'Retrieving projects',
			body
		};
	}
	if (count === 0) {
		return {
			title: 'Retrieving project data',
			body: 'Loading sprints from the connected projects.'
		};
	}
	if (count === 1) {
		const project = notice.projects[0];
		const label = project.name ? `${project.key} (${project.name})` : project.key;
		return {
			title: 'Retrieving project data',
			body: `Loading sprints from ${label}.`
		};
	}
	const many = count > PROJECT_SEARCH_THRESHOLD;
	return {
		title: 'Retrieving project data',
		body: many ? `Loading sprints from ${count} projects. This takes longer when many projects are in view.` : `Loading sprints from ${count} projects.`
	};
}
