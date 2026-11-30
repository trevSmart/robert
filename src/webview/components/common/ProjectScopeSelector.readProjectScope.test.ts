import { describe, it, expect } from 'vitest';
import { readProjectScope } from './ProjectScopeSelector';

describe('readProjectScope', () => {
	it('reads the site source and keeps only string names', () => {
		const scope = readProjectScope({ projects: ['A'], source: 'site', names: { A: 'Alpha', B: 3 } });
		expect(scope.source).toBe('site');
		expect(scope.names).toEqual({ A: 'Alpha' });
	});

	it('defaults to configured', () => {
		expect(readProjectScope({ projects: ['A'] }).source).toBe('configured');
		expect(readProjectScope({ projects: ['A'], source: 'other' }).source).toBe('configured');
	});
});
