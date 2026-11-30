import { describe, expect, it } from 'vitest';
import { navigationAfterProjectChange } from './navigationAfterProjectChange';

describe('navigationAfterProjectChange', () => {
	it('stays on the sprint list and does not open a sprint', () => {
		expect(
			navigationAfterProjectChange({
				activeSection: 'portfolio',
				currentScreen: 'iterations',
				portfolioView: 'bySprints'
			})
		).toEqual({
			activeSection: 'portfolio',
			currentScreen: 'iterations',
			portfolioView: 'bySprints',
			autoOpenCurrentSprint: false
		});
	});

	it('leaves a sprint detail for the sprint list instead of opening another sprint', () => {
		const next = navigationAfterProjectChange({
			activeSection: 'portfolio',
			currentScreen: 'userStories',
			portfolioView: 'bySprints'
		});
		expect(next.currentScreen).toBe('iterations');
		expect(next.autoOpenCurrentSprint).toBe(false);
	});

	it('returns a story opened inside a sprint to the sprint list', () => {
		expect(
			navigationAfterProjectChange({
				activeSection: 'portfolio',
				currentScreen: 'userStoryDetail',
				portfolioView: 'bySprints'
			}).currentScreen
		).toBe('iterations');
	});

	it('keeps the user story list', () => {
		expect(
			navigationAfterProjectChange({
				activeSection: 'portfolio',
				currentScreen: 'allUserStories',
				portfolioView: 'allUserStories'
			})
		).toMatchObject({
			activeSection: 'portfolio',
			currentScreen: 'allUserStories',
			portfolioView: 'allUserStories',
			autoOpenCurrentSprint: false
		});
	});

	it('returns a story opened from the user story list to that list', () => {
		expect(
			navigationAfterProjectChange({
				activeSection: 'portfolio',
				currentScreen: 'userStoryDetail',
				portfolioView: 'allUserStories'
			}).currentScreen
		).toBe('allUserStories');
	});

	it('returns a defect detail to the defect list', () => {
		expect(
			navigationAfterProjectChange({
				activeSection: 'portfolio',
				currentScreen: 'defectDetail',
				portfolioView: 'allDefects'
			})
		).toMatchObject({ currentScreen: 'defects', portfolioView: 'allDefects', autoOpenCurrentSprint: false });
	});

	it('stays on the current section outside Portfolio', () => {
		expect(
			navigationAfterProjectChange({
				activeSection: 'home',
				currentScreen: 'iterations',
				portfolioView: 'bySprints'
			})
		).toMatchObject({ activeSection: 'home', currentScreen: 'iterations', autoOpenCurrentSprint: false });
	});
});
