import type { UserStory, JiraDefect, Iteration } from '../../types/jira';

/**
 * Interface per mètriques de velocitat per sprint
 */
export interface VelocityData {
	sprintName: string;
	points: number;
	completedStories: number;
}

/**
 * Interface per distribució d'estats
 */
export interface StateDistribution {
	state: string;
	count: number;
	percentage: number;
}

/**
 * Interface per distribució blocked/not blocked
 */
export interface BlockedDistribution {
	status: 'Blocked' | 'Not Blocked';
	count: number;
	percentage: number;
}

/**
 * Interface per defects agregats per severitat
 */
export interface DefectsBySeverity {
	sprint: string;
	severity: string;
	open: number;
	closed: number;
}

/**
 * Calcula la velocitat (hores totals planificades del sprint) per cada sprint
 * Uses iteration.taskEstimateTotal when available (Jira API pre-calculates); otherwise sums from user stories.
 * @param userStories - Llista de user stories (used for completedStories count and fallback when iteration.taskEstimateTotal is null)
 * @param iterations - Llista d'iteracions (taskEstimateTotal preferred for points)
 * @param numberOfSprints - Nombre de sprints a incloure (per defecte 6)
 * @returns Array de VelocityData ordenat per sprint (més antic primer). points = iteration.taskEstimateTotal or sum of US TaskEstimateTotal.
 */
export function calculateVelocity(userStories: UserStory[], iterations: Iteration[], numberOfSprints: number = 6): VelocityData[] {
	// Filtrar sprints que han acabat o estem dins (sprint actual)
	const today = new Date();
	today.setHours(23, 59, 59, 999);

	const sortedIterations = iterations
		.filter(iteration => {
			const startDate = new Date(iteration.startDate);
			const endDate = new Date(iteration.endDate);
			// Incloure: sprints completats (endDate <= today) O sprints en curs (startDate <= today <= endDate)
			return endDate <= today || (startDate <= today && endDate > today);
		})
		.sort((a, b) => {
			const dateA = new Date(a.endDate).getTime();
			const dateB = new Date(b.endDate).getTime();
			return dateB - dateA; // Més recent primer
		})
		.slice(0, numberOfSprints)
		.reverse(); // Invertir per tenir més antic primer

	// Use iteration.taskEstimateTotal when available (Jira API pre-calculates); fallback to summing user stories
	const velocityData: VelocityData[] = sortedIterations.map(iteration => {
		const sprintStories = userStories.filter(story => story.iteration === iteration.name);
		const completedStories = sprintStories.filter(story => story.scheduleState === 'Completed' || story.scheduleState === 'Accepted');

		const points = iteration.taskEstimateTotal != null ? iteration.taskEstimateTotal : sprintStories.reduce((sum, story) => sum + (story.taskEstimateTotal || 0), 0);

		return {
			sprintName: iteration.name,
			points: Math.round(points * 10) / 10, // Mantenir un decimal (p.ex. 1925.6)
			completedStories: completedStories.length
		};
	});

	return velocityData;
}

/**
 * Calcula la mitjana de velocitat dels últims sprints
 * @param velocityData - Dades de velocitat per sprint
 * @returns Mitjana de hores per sprint
 */
export function calculateAverageVelocity(velocityData: VelocityData[]): number {
	if (velocityData.length === 0) return 0;
	const totalPoints = velocityData.reduce((sum, sprint) => sum + sprint.points, 0);
	return Math.round(totalPoints / velocityData.length);
}

/**
 * Calcula Work In Progress (WIP) - nombre de stories actives
 * @param userStories - Llista de user stories
 * @returns Nombre de stories en In-Progress
 */
export function calculateWIP(userStories: UserStory[]): number {
	return userStories.filter(story => story.scheduleState === 'In-Progress').length;
}

/**
 * Calcula el nombre d'items bloquejats
 * @param userStories - Llista de user stories
 * @param defects - Llista de defects (opcional)
 * @returns Nombre total d'items bloquejats
 */
export function calculateBlockedItems(userStories: UserStory[], defects: JiraDefect[] = []): number {
	const blockedStories = userStories.filter(story => story.blocked === true).length;
	const blockedDefects = defects.filter(defect => defect.blocked === true).length;
	return blockedStories + blockedDefects;
}

/**
 * Agrupa user stories per scheduleState
 * @param userStories - Llista de user stories
 * @param iterationName - Nom del sprint (opcional, per filtrar)
 * @returns Array de StateDistribution amb counts i percentatges
 */
export function groupByState(userStories: UserStory[], iterationName?: string): StateDistribution[] {
	// Filtrar per iteració si s'especifica
	let filteredStories = userStories;
	if (iterationName) {
		filteredStories = userStories.filter(story => story.iteration === iterationName);
	}

	const total = filteredStories.length;
	if (total === 0) {
		return [];
	}

	// Agrupar per estat
	const stateCounts = new Map<string, number>();
	filteredStories.forEach(story => {
		const state = story.scheduleState || 'Unknown';
		stateCounts.set(state, (stateCounts.get(state) || 0) + 1);
	});

	// Convertir a array amb percentatges
	const distribution: StateDistribution[] = [];
	stateCounts.forEach((count, state) => {
		distribution.push({
			state: state,
			count: count,
			percentage: Math.round((count / total) * 100)
		});
	});

	// Ordenar per nombre de stories (descendent)
	return distribution.sort((a, b) => b.count - a.count);
}

/**
 * Agrupa user stories per blocked status
 * @param userStories - Llista de user stories
 * @param iterationName - Nom de la iteració opcional per filtrar
 * @returns Array de BlockedDistribution
 */
export function groupByBlockedStatus(userStories: UserStory[], iterationName?: string): BlockedDistribution[] {
	// Filtrar per iteració si s'especifica
	let filteredStories = userStories;
	if (iterationName) {
		filteredStories = userStories.filter(story => story.iteration === iterationName);
	}

	const total = filteredStories.length;
	if (total === 0) {
		return [];
	}

	// Agrupar per blocked status
	const blockedCount = filteredStories.filter(story => story.blocked).length;
	const notBlockedCount = total - blockedCount;

	// Convertir a array amb percentatges
	const distribution: BlockedDistribution[] = [];

	if (blockedCount > 0) {
		distribution.push({
			status: 'Blocked',
			count: blockedCount,
			percentage: Math.round((blockedCount / total) * 100)
		});
	}

	if (notBlockedCount > 0) {
		distribution.push({
			status: 'Not Blocked',
			count: notBlockedCount,
			percentage: Math.round((notBlockedCount / total) * 100)
		});
	}

	// Ordenar per nombre (descendent)
	return distribution.sort((a, b) => b.count - a.count);
}

/**
 * Normalitza els valors de severitat que retorna Jira a les categories del gràfic.
 * Jira retorna valors com "Minor Problem", "Major Problem", "Crash/Data Loss", "Cosmetic",
 * "None"/"Unset" o buit, que no coincideixen directament amb les etiquetes del gràfic.
 */
export function normalizeSeverity(severity: string | null | undefined): 'Critical' | 'Major' | 'Minor' | 'Cosmetic' | 'Unset' {
	const value = (severity || '').trim().toLowerCase();

	if (value.includes('crash') || value.includes('data loss') || value.includes('critical') || value.includes('crítica') || value.includes('highest') || value.includes('impedimento')) return 'Critical';
	if (value.includes('major') || value.includes('alta') || value === 'high' || value.includes('high (')) return 'Major';
	if (value.includes('minor') || value.includes('media') || value === 'medium' || value.includes('medium (')) return 'Minor';
	if (value.includes('cosmetic') || value.includes('baja') || value === 'low' || value === 'lowest') return 'Cosmetic';
	return 'Unset';
}

/**
 * Agrupa defects per severitat i estat
 * @param defects - Llista de defects
 * @param iterations - Llista d'iteracions per agrupar per sprint
 * @param numberOfSprints - Nombre de sprints a incloure
 * @returns Array de DefectsBySeverity
 */
export function aggregateDefectsBySeverity(defects: JiraDefect[], iterations: Iteration[], numberOfSprints: number = 6): DefectsBySeverity[] {
	// Filtrar només sprints passats o actuals
	const today = new Date();
	today.setHours(23, 59, 59, 999);

	const pastIterations = iterations
		.filter(iteration => {
			const startDate = new Date(iteration.startDate);
			const endDate = new Date(iteration.endDate);
			// Incloure: sprints completats (endDate <= today) O sprints en curs (startDate <= today <= endDate)
			return endDate <= today || (startDate <= today && endDate > today);
		})
		.sort((a, b) => {
			const dateA = new Date(a.endDate).getTime();
			const dateB = new Date(b.endDate).getTime();
			return dateB - dateA;
		})
		.slice(0, numberOfSprints)
		.reverse();

	const result: DefectsBySeverity[] = [];

	// Per cada sprint i severitat, comptar open vs closed
	pastIterations.forEach(iteration => {
		const sprintDefects = defects.filter(defect => defect.iteration === iteration.name);

		// Agrupar per severitat (normalitzant els valors reals de Jira a les categories del gràfic)
		const severities = ['Critical', 'Major', 'Minor', 'Cosmetic', 'Unset'];
		severities.forEach(severity => {
			const defectsWithSeverity = sprintDefects.filter(defect => normalizeSeverity(defect.severity) === severity);

			const open = defectsWithSeverity.filter(defect => defect.state !== 'Closed' && defect.state !== 'Fixed').length;

			const closed = defectsWithSeverity.filter(defect => defect.state === 'Closed' || defect.state === 'Fixed').length;

			// Sempre afegir el registre, fins i tot si els contadors són zero
			result.push({
				sprint: iteration.name,
				severity: severity,
				open: open,
				closed: closed
			});
		});
	});

	return result;
}

/**
 * Calcula hores completades del sprint actual
 * @param userStories - Llista de user stories
 * @param currentIterationName - Nom del sprint actual
 * @returns Nombre de hores completades
 */
export function calculateCompletedPoints(userStories: UserStory[], currentIterationName?: string): number {
	let filteredStories = userStories;

	if (currentIterationName) {
		filteredStories = userStories.filter(story => story.iteration === currentIterationName);
	}

	const completedStories = filteredStories.filter(story => story.scheduleState === 'Completed' || story.scheduleState === 'Accepted');

	return completedStories.reduce((sum, story) => sum + (story.taskEstimateTotal || 0), 0);
}

/**
 * Resultat de decidir quin sprint mostra la card "Sprint Readiness".
 * - `target`: sprint del qual cal carregar les user stories (null si no n'hi ha cap).
 * - `notice`: avís a mostrar sobre el gràfic (p. ex. quan es fa servir el sprint actual com a alternativa).
 * - `emptyMessage`: missatge si el gràfic queda sense dades.
 */
export interface ReadinessTarget<T> {
	target: T | null;
	notice: string | null;
	emptyMessage: string;
}

/**
 * Decideix el sprint de la card "Sprint Readiness".
 * Amb `selected === 'next'` es mostra el sprint següent; si encara no s'ha creat, es fa servir
 * el sprint actual (amb un avís) en lloc de deixar la card buida.
 */
export function resolveReadinessTarget<T extends { objectId: string; name: string; endDate?: string | null }>(selected: string, iterations: T[], nextIteration: T | null, currentIteration: T | null): ReadinessTarget<T> {
	const noStoriesIn = (it: T) => `No user stories in ${it.name}.`;

	if (selected !== 'next') {
		// Picked by id: sprint names repeat across projects.
		const target = iterations.find(it => it.objectId === selected) ?? null;
		return target ? { target, notice: null, emptyMessage: noStoriesIn(target) } : { target: null, notice: null, emptyMessage: 'The selected sprint was not found. Pick a sprint above.' };
	}

	if (nextIteration) {
		return { target: nextIteration, notice: null, emptyMessage: noStoriesIn(nextIteration) };
	}

	if (currentIteration) {
		const end = currentIteration.endDate ? new Date(currentIteration.endDate) : null;
		const endLabel = end && !Number.isNaN(end.getTime()) ? ` (ends ${end.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })})` : '';
		return {
			target: currentIteration,
			notice: `No upcoming sprint has been created yet. Showing the current sprint${endLabel}.`,
			emptyMessage: noStoriesIn(currentIteration)
		};
	}

	return { target: null, notice: null, emptyMessage: 'No current or upcoming sprint found. Pick a sprint above.' };
}
