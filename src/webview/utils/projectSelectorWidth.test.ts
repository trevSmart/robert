import { describe, expect, it } from 'vitest';
import { projectSelectorMaxWidth } from './projectSelectorWidth';

describe('projectSelectorMaxWidth', () => {
	it('uses the full label when the bar has room', () => {
		expect(projectSelectorMaxWidth(320, 500, 1200)).toBe(320);
	});

	it('stops at the ceiling when the label is longer than the bar can usefully show', () => {
		expect(projectSelectorMaxWidth(900, 800, 1400)).toBe(640);
	});

	it('fills leftover room that is wider than the floor but shorter than the label', () => {
		expect(projectSelectorMaxWidth(500, 240, 900)).toBe(240);
	});

	it('keeps the floor when growing would push the tabs into the overflow menu', () => {
		expect(projectSelectorMaxWidth(500, 100, 900)).toBe(180);
	});

	it('stays compact for a short label', () => {
		expect(projectSelectorMaxWidth(120, 600, 1000)).toBe(120);
	});

	it('does not exceed the bar', () => {
		expect(projectSelectorMaxWidth(500, 400, 160)).toBe(160);
	});
});
