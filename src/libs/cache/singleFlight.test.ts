import { describe, expect, it, vi } from 'vitest';
import { singleFlight } from './singleFlight';

describe('singleFlight', () => {
	it('runs one load for overlapping calls and lets a later call run again', async () => {
		const load = vi.fn(async () => {
			await Promise.resolve();
			return 'sprints';
		});
		const key = `iterations-${Date.now()}`;

		const [first, second] = await Promise.all([singleFlight(key, load), singleFlight(key, load)]);

		expect(first).toBe('sprints');
		expect(second).toBe('sprints');
		expect(load).toHaveBeenCalledTimes(1);

		await singleFlight(key, load);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('does not keep a failed load', async () => {
		const key = `failed-${Date.now()}`;
		const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('ok');

		await expect(singleFlight(key, load)).rejects.toThrow('down');
		await expect(singleFlight(key, load)).resolves.toBe('ok');
		expect(load).toHaveBeenCalledTimes(2);
	});
});
