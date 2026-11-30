export interface IterationLoadProgress {
	loaded: number;
	total: number;
}

const listeners = new Set<(progress: IterationLoadProgress) => void>();
let latest: IterationLoadProgress | null = null;

/** The in-flight sprint query reports how many issues it has read, and how many it expects. */
export function publishIterationLoadProgress(progress: IterationLoadProgress): void {
	latest = progress;
	for (const listener of [...listeners]) listener(progress);
}

/** Forgets the last report so the next load does not start from a finished bar. */
export function clearIterationLoadProgress(): void {
	latest = null;
}

/** Latest report of the in-flight sprint query, if one is running. */
export function currentIterationLoadProgress(): IterationLoadProgress | null {
	return latest;
}

/**
 * Hears sprint-query progress, including a fetch that the welcome animation already started.
 * Replays the latest report so a view that opens mid-fetch does not sit at zero.
 */
export function subscribeIterationLoadProgress(listener: (progress: IterationLoadProgress) => void): () => void {
	listeners.add(listener);
	if (latest) listener(latest);
	return () => listeners.delete(listener);
}
