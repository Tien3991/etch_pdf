import { describe, expect, it, vi } from 'vitest';

// The obsidian package ships type definitions only, and actions.ts, which
// owns the view types this module walks, imports FileView as a value.
vi.mock('obsidian', () => ({ FileView: class {} }));

import { closeTabsShowing } from './tabs';

type AppArg = Parameters<typeof closeTabsShowing>[0];
type FileArg = Parameters<typeof closeTabsShowing>[1];

interface StubLeaf {
	type: string;
	detached: boolean;
	getViewState: () => { type: string; state?: Record<string, unknown> };
	detach: () => void;
}

/**
 * A tab as this module sees one: a view type and a state. `file` undefined
 * is a tab with no state at all.
 */
function tab(type: string, file?: string): StubLeaf {
	const leaf: StubLeaf = {
		type,
		detached: false,
		getViewState: () => ({
			type,
			state: file === undefined ? undefined : { file },
		}),
		detach: () => {
			leaf.detached = true;
		},
	};
	return leaf;
}

function workspaceOf(leaves: StubLeaf[]): AppArg {
	return {
		workspace: {
			getLeavesOfType: (type: string) =>
				leaves.filter((leaf) => leaf.type === type && !leaf.detached),
		},
	} as unknown as AppArg;
}

const file = (path: string): FileArg => ({ path }) as FileArg;

describe('closeTabsShowing', () => {
	it('closes the tab showing the file', () => {
		const pdf = tab('pdf', 'Books/Real Analysis.pdf');
		const closed = closeTabsShowing(
			workspaceOf([pdf]),
			file('Books/Real Analysis.pdf'),
		);
		expect(closed).toBe(1);
		expect(pdf.detached).toBe(true);
	});

	it('closes every tab showing it, and counts them', () => {
		const first = tab('pdf', 'Books/Real Analysis.pdf');
		const second = tab('pdf', 'Books/Real Analysis.pdf');
		const closed = closeTabsShowing(
			workspaceOf([first, second]),
			file('Books/Real Analysis.pdf'),
		);
		expect(closed).toBe(2);
		expect(first.detached && second.detached).toBe(true);
	});

	it('closes an image the same way', () => {
		const image = tab('image', 'Shots/Sheet.png');
		expect(closeTabsShowing(workspaceOf([image]), file('Shots/Sheet.png'))).toBe(
			1,
		);
		expect(image.detached).toBe(true);
	});

	it('leaves tabs showing other files open', () => {
		const target = tab('pdf', 'Books/Real Analysis.pdf');
		const other = tab('pdf', 'Books/Algebra.pdf');
		const picture = tab('image', 'Shots/Sheet.png');
		closeTabsShowing(
			workspaceOf([other, target, picture]),
			file('Books/Real Analysis.pdf'),
		);
		expect(target.detached).toBe(true);
		expect(other.detached).toBe(false);
		expect(picture.detached).toBe(false);
	});

	it('tells files apart by their whole path, not their name', () => {
		const elsewhere = tab('pdf', 'Archive/Sheet.pdf');
		const closed = closeTabsShowing(
			workspaceOf([elsewhere]),
			file('Books/Sheet.pdf'),
		);
		expect(closed).toBe(0);
		expect(elsewhere.detached).toBe(false);
	});

	it('leaves panes that only follow the file', () => {
		// Obsidian's outline, backlink and outgoing-link panes name the file
		// on screen in their own state. They are not the file being open, and
		// closing one would take a side pane away.
		const followers = ['outline', 'backlink', 'outgoing-link', 'markdown'].map(
			(type) => tab(type, 'Books/Real Analysis.pdf'),
		);
		const pdf = tab('pdf', 'Books/Real Analysis.pdf');
		const closed = closeTabsShowing(
			workspaceOf([...followers, pdf]),
			file('Books/Real Analysis.pdf'),
		);
		expect(closed).toBe(1);
		expect(followers.some((leaf) => leaf.detached)).toBe(false);
	});

	it('leaves a tab that has no state or names no file', () => {
		const bare = tab('pdf');
		const empty = tab('pdf', '');
		const closed = closeTabsShowing(
			workspaceOf([bare, empty]),
			file('Books/Real Analysis.pdf'),
		);
		expect(closed).toBe(0);
		expect(bare.detached || empty.detached).toBe(false);
	});

	it('does nothing when the file is not open', () => {
		expect(closeTabsShowing(workspaceOf([]), file('Books/Real Analysis.pdf'))).toBe(
			0,
		);
	});
});
