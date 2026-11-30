import { describe, it, expect, beforeEach } from 'vitest';
import { getProjectColor, getProjectColorIndex, getProjectColors, hashProjectName, PROJECT_PALETTE, setProjectColorAssignments } from './projectColors';

describe('project colours (webview)', () => {
	beforeEach(() => setProjectColorAssignments(null));

	it('uses the index assigned by the host', () => {
		setProjectColorAssignments({ DSS: 3, ABC: 0 });
		expect(getProjectColor('DSS')).toBe(PROJECT_PALETTE[3]);
		expect(getProjectColor('ABC')).toBe(PROJECT_PALETTE[0]);
	});

	it('falls back to a stable hash for projects without an assignment', () => {
		const index = getProjectColorIndex('Unconfigured');
		expect(index).toBe(hashProjectName('Unconfigured') % PROJECT_PALETTE.length);
		expect(getProjectColorIndex('Unconfigured')).toBe(index);
	});

	it('ignores out-of-range indices', () => {
		setProjectColorAssignments({ DSS: 42 });
		expect(getProjectColorIndex('DSS')).toBe(hashProjectName('DSS') % PROJECT_PALETTE.length);
	});

	it('derives the tint and border from the marker colour', () => {
		setProjectColorAssignments({ DSS: 0 });
		expect(getProjectColors('DSS')).toEqual({
			marker: '#0094c9',
			background: 'rgb(0 148 201 / 12%)',
			border: 'rgb(0 148 201 / 35%)',
			strongBackground: 'rgb(0 148 201 / 18%)',
			strongBorder: 'rgb(0 148 201 / 55%)'
		});
	});
});
