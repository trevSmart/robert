/**
 * Projects of a list setting, as the host reads them (`parseProjectList` in `src/libs/provider/projectScope.ts`):
 * comma-separated, trimmed, no blanks. Duplicates are compared ignoring case, so the editor does not add
 * "dss" next to "DSS".
 */
export function parseProjectList(value: unknown): string[] {
	if (typeof value !== 'string') return [];
	const seen = new Set<string>();
	const projects: string[] = [];
	for (const part of value.split(',')) {
		const project = part.trim();
		const key = project.toLowerCase();
		if (!project || seen.has(key)) continue;
		seen.add(key);
		projects.push(project);
	}
	return projects;
}
