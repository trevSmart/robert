const flights = new Map<string, Promise<unknown>>();

/**
 * Runs `load` once per key. A second call made while the first is still going
 * receives the same promise, so the welcome animation and the first view share
 * one provider fetch instead of starting it twice.
 * A rejection is not remembered: the next call may try again.
 */
export function singleFlight<T>(key: string, load: () => Promise<T>): Promise<T> {
	const current = flights.get(key) as Promise<T> | undefined;
	if (current) return current;
	const created = load().finally(() => {
		if (flights.get(key) === created) flights.delete(key);
	});
	flights.set(key, created);
	return created;
}
