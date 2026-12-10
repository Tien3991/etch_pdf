import { describe, expect, it, vi } from 'vitest';

// The obsidian package ships type definitions only, and opened.ts tells the
// kinds of view apart with instanceof, so the classes have to exist. They
// carry what Obsidian's own carry: a view is a side pane unless it says it
// opens files, and a file view says so.
const fakes = vi.hoisted(() => {
	class TFile {
		constructor(public path: string) {}
	}
	class View {
		navigation = false;
		constructor(readonly leaf: object) {}
	}
	class FileView extends View {
		navigation = true;
		file: TFile | null = null;
	}
	return { TFile, View, FileView };
});
vi.mock('obsidian', () => fakes);

import { OpenWatch } from './opened';

type AppArg = ConstructorParameters<typeof OpenWatch>[0];
type File = InstanceType<typeof fakes.TFile>;
type AnyView = InstanceType<typeof fakes.View>;

interface Tab {
	view: AnyView;
	isDeferred: boolean;
	state?: Record<string, unknown>;
	getViewState: () => { type: string; state?: Record<string, unknown> };
}

/**
 * A workspace as this module sees one, with the moves a user makes in it.
 * None of the moves asks the watch anything; a test does that itself, where
 * Obsidian would send an event.
 */
class Desk {
	private readonly tabs: Tab[] = [];
	private readonly vault = new Map<string, File>();
	private active: Tab | null = null;
	private recent: Tab | null = null;
	readonly watch: OpenWatch;

	constructor() {
		const app = {
			workspace: {
				// As Obsidian does it: the walk ends at the first callback
				// that returns something.
				iterateAllLeaves: (callback: (leaf: Tab) => unknown) => {
					for (const tab of this.tabs) if (callback(tab)) return;
				},
				getActiveViewOfType: (type: abstract new (...args: never[]) => unknown) =>
					this.active && this.active.view instanceof type
						? this.active.view
						: null,
				// Obsidian's rule: the tab in front, or with a side pane in
				// front the tab that last was.
				getActiveFile: () => {
					const tab = this.active?.view.navigation ? this.active : this.recent;
					return tab && tab.view instanceof fakes.FileView
						? tab.view.file
						: null;
				},
			},
			vault: {
				getAbstractFileByPath: (path: string) => this.vault.get(path) ?? null,
			},
		};
		this.watch = new OpenWatch(app as unknown as AppArg);
	}

	/** A file the vault knows. */
	file(path: string): File {
		const file = new fakes.TFile(path);
		this.vault.set(path, file);
		return file;
	}

	private add(build: (tab: Tab) => AnyView, state?: Record<string, unknown>): Tab {
		const tab = {
			isDeferred: false,
			state,
			getViewState: () => ({ type: 'any', state: tab.state }),
		} as Tab;
		tab.view = build(tab);
		this.tabs.push(tab);
		return tab;
	}

	/** A tab showing a file, or an empty one. It is not brought forward. */
	tab(file: File | null): Tab {
		if (!file) return this.other(true);
		return this.add((tab) => {
			const view = new fakes.FileView(tab);
			view.file = file;
			return view;
		});
	}

	/**
	 * A view that is not a file view: an empty tab or a graph when it opens
	 * files, a side pane such as the file list when it does not.
	 */
	other(navigation: boolean, state?: Record<string, unknown>): Tab {
		return this.add((tab) => {
			const view = new fakes.View(tab);
			view.navigation = navigation;
			return view;
		}, state);
	}

	/** A side pane that follows a file, as the outline does. */
	follower(file: File | null): Tab {
		const tab = this.tab(file ?? this.file('placeholder.md'));
		tab.view.navigation = false;
		if (!file) (tab.view as InstanceType<typeof fakes.FileView>).file = null;
		return tab;
	}

	/** A background tab Obsidian has restored but not built. */
	unbuilt(state: Record<string, unknown>): Tab {
		const tab = this.other(false, state);
		tab.isDeferred = true;
		return tab;
	}

	/**
	 * The tab gets a file view, as it does when Obsidian builds a background
	 * tab or the tab moves to a file of another format. `null` is the moment
	 * in between, when the view is there and its file is not yet.
	 */
	show(tab: Tab, file: File | null): void {
		const view = new fakes.FileView(tab);
		view.file = file;
		tab.view = view;
		tab.isDeferred = false;
	}

	/** The tab goes back to being an empty one. */
	empty(tab: Tab): void {
		const view = new fakes.View(tab);
		view.navigation = true;
		tab.view = view;
	}

	/** The tab is closed. Whatever a test brings forward next is its call. */
	close(tab: Tab): void {
		this.tabs.splice(this.tabs.indexOf(tab), 1);
		if (this.active === tab) this.active = null;
		if (this.recent === tab) this.recent = null;
	}

	focus(tab: Tab): void {
		this.active = tab;
		if (tab.view.navigation) this.recent = tab;
	}

	/** Open in the tab in front, the way a tapped link does. */
	openHere(file: File): void {
		if (!this.active) throw new Error('no tab in front');
		this.show(this.active, file);
	}

	/** Open in a new tab and bring it forward. */
	openInNewTab(file: File): Tab {
		const tab = this.tab(file);
		this.focus(tab);
		return tab;
	}

	/** A workspace with one note in front, already noted. */
	static withNote(): { desk: Desk; note: File; noteTab: Tab } {
		const desk = new Desk();
		const note = desk.file('Index.md');
		const noteTab = desk.tab(note);
		desk.focus(noteTab);
		desk.watch.noteOpenTabs();
		return { desk, note, noteTab };
	}
}

describe('OpenWatch as Obsidian launches', () => {
	it('says nothing until the tabs have been noted', () => {
		// Obsidian reports the tab it restored before any plugin's ready
		// callback runs. That report must not hand the file off: it is the
		// relaunch that follows iPadOS reclaiming Obsidian mid-markup.
		const desk = new Desk();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.focus(desk.tab(pdf));

		expect(desk.watch.opened()).toBeNull();
		expect(desk.watch.opened()).toBeNull();
	});

	it('does not take the restored tab for an open once noted', () => {
		const desk = new Desk();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.focus(desk.tab(pdf));
		desk.watch.opened();
		desk.watch.noteOpenTabs();

		expect(desk.watch.opened()).toBeNull();
	});

	it('does not take a background tab for an open when it is first visited', () => {
		const desk = new Desk();
		const front = desk.file('Index.md');
		const pdf = desk.file('Books/Analysis.pdf');
		desk.focus(desk.tab(front));
		const background = desk.unbuilt({ file: pdf.path });
		desk.watch.noteOpenTabs();

		// In front with its view not built, then built and still without its
		// file: nothing to say at either point, and nothing lost.
		desk.focus(background);
		expect(desk.watch.opened()).toBeNull();
		desk.show(background, null);
		expect(desk.watch.opened()).toBeNull();
		desk.show(background, pdf);
		expect(desk.watch.opened()).toBeNull();
	});

	it('nor one whose file the vault had not found when it was noted', () => {
		// A layout can arrive ahead of a file, over a sync for one. The tab
		// is then known by its path alone.
		const desk = new Desk();
		desk.focus(desk.tab(desk.file('Index.md')));
		const background = desk.unbuilt({ file: 'Books/Analysis.pdf' });
		desk.watch.noteOpenTabs();

		desk.focus(background);
		desk.show(background, desk.file('Books/Analysis.pdf'));
		expect(desk.watch.opened()).toBeNull();
	});

	it('knows the file of a background tab through a rename', () => {
		const desk = new Desk();
		desk.focus(desk.tab(desk.file('Index.md')));
		const pdf = desk.file('Books/Analysis.pdf');
		const background = desk.unbuilt({ file: pdf.path });
		desk.watch.noteOpenTabs();

		pdf.path = 'Books/Real analysis.pdf';
		desk.focus(background);
		desk.show(background, pdf);
		expect(desk.watch.opened()).toBeNull();
	});

	it('still reports another file opened in a tab known by its path', () => {
		const desk = new Desk();
		desk.focus(desk.tab(desk.file('Index.md')));
		const background = desk.unbuilt({ file: 'Books/Analysis.pdf' });
		desk.watch.noteOpenTabs();

		const other = desk.file('Books/Algebra.pdf');
		desk.focus(background);
		desk.show(background, other);
		expect(desk.watch.opened()).toBe(other);
	});

	it('reads no file out of a tab that is built and is not a file view', () => {
		// Only a tab still waiting to be built is known by its saved state.
		const desk = new Desk();
		desk.focus(desk.tab(desk.file('Index.md')));
		const pdf = desk.file('Books/Analysis.pdf');
		const graph = desk.other(true, { file: pdf.path });
		desk.watch.noteOpenTabs();

		// So the file is new to the tab when the tab later opens it.
		desk.show(graph, pdf);
		desk.focus(graph);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('reads no file out of a saved state that names none', () => {
		const desk = new Desk();
		desk.focus(desk.tab(desk.file('Index.md')));
		const pdf = desk.file('Books/Analysis.pdf');
		const tabs = [desk.unbuilt({}), desk.unbuilt({ file: 42 })];
		desk.watch.noteOpenTabs();

		for (const tab of tabs) {
			desk.focus(tab);
			desk.show(tab, pdf);
			expect(desk.watch.opened()).toBe(pdf);
			desk.empty(tab);
			expect(desk.watch.opened()).toBeNull();
		}
	});
});

describe('OpenWatch.opened', () => {
	it('reports a file opened in the tab in front', () => {
		const { desk } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');

		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('reports it once, however often it is asked', () => {
		// Two workspace events can arrive for one open.
		const { desk } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');

		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);
		expect(desk.watch.opened()).toBeNull();
		expect(desk.watch.opened()).toBeNull();
	});

	it('reports a file opened in a new tab', () => {
		const { desk } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');

		desk.openInNewTab(pdf);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('says nothing for a switch between tabs that are already open', () => {
		const desk = new Desk();
		const noteTab = desk.tab(desk.file('Index.md'));
		const pdfTab = desk.tab(desk.file('Books/Analysis.pdf'));
		desk.focus(noteTab);
		desk.watch.noteOpenTabs();

		for (const tab of [pdfTab, noteTab, pdfTab, noteTab]) {
			desk.focus(tab);
			expect(desk.watch.opened()).toBeNull();
		}
	});

	it('says nothing for a return to a tab it has reported', () => {
		const { desk, noteTab } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		const pdfTab = desk.openInNewTab(pdf);
		expect(desk.watch.opened()).toBe(pdf);

		desk.focus(noteTab);
		expect(desk.watch.opened()).toBeNull();
		desk.focus(pdfTab);
		expect(desk.watch.opened()).toBeNull();
	});

	it('reports a file again when its tab comes back to it from another', () => {
		// Going back in a tab's history opens the file again.
		const { desk, note } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');

		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);
		desk.openHere(note);
		expect(desk.watch.opened()).toBe(note);
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('reports a file reopened after its tab was closed', () => {
		// "Close file after handoff" leaves an empty tab in front, and the
		// same file is then the next thing opened.
		const { desk, noteTab } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);

		desk.close(noteTab);
		desk.focus(desk.tab(null));
		expect(desk.watch.opened()).toBeNull();
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('reports a file reopened in a tab that went empty in between', () => {
		// Back to the start of a new tab's history, then forward again.
		const { desk, noteTab } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);

		desk.empty(noteTab);
		expect(desk.watch.opened()).toBeNull();
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('says nothing while a file view is between files, then reports the open', () => {
		// A tap in the file list brings the tab forward before its new view
		// has its file, and an event can land in that moment.
		const { desk, noteTab } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');

		desk.show(noteTab, null);
		expect(desk.watch.opened()).toBeNull();
		desk.show(noteTab, pdf);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('does not lose the file in front while a second view of it is built', () => {
		const { desk } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);

		const split = desk.tab(desk.file('placeholder.md'));
		desk.show(split, null);
		desk.focus(split);
		expect(desk.watch.opened()).toBeNull();
		desk.show(split, pdf);
		expect(desk.watch.opened()).toBeNull();
	});

	it('does not take a second view of the file in front for an open', () => {
		// Splitting a tab puts the same file in a tab never seen before.
		const { desk, noteTab } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);

		const split = desk.openInNewTab(pdf);
		expect(desk.watch.opened()).toBeNull();

		// And the split is known from then on, though it was not reported.
		const elsewhere = desk.openInNewTab(desk.file('Notes.md'));
		desk.watch.opened();
		for (const tab of [split, elsewhere, noteTab, split]) {
			desk.focus(tab);
			expect(desk.watch.opened()).toBeNull();
		}
	});

	it('ignores a side pane taking the focus', () => {
		const { desk, noteTab } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.openHere(pdf);
		expect(desk.watch.opened()).toBe(pdf);

		desk.focus(desk.other(false));
		expect(desk.watch.opened()).toBeNull();
		desk.focus(noteTab);
		expect(desk.watch.opened()).toBeNull();
	});

	it('does not take a pane that follows the file for the tab showing it', () => {
		// The outline is a file view too, and shows the same file.
		const { desk, note, noteTab } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		const outline = desk.follower(note);

		desk.focus(outline);
		desk.show(noteTab, pdf);
		(outline.view as InstanceType<typeof fakes.FileView>).file = pdf;
		expect(desk.watch.opened()).toBeNull();

		// The open is reported when its tab is in front, not lost.
		desk.focus(noteTab);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('reports a tab opened in the background when it is brought forward', () => {
		const { desk } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		const background = desk.tab(pdf);

		desk.focus(background);
		expect(desk.watch.opened()).toBe(pdf);
	});

	it('knows a file through a rename', () => {
		const desk = new Desk();
		const noteTab = desk.tab(desk.file('Index.md'));
		const pdf = desk.file('Books/Analysis.pdf');
		const pdfTab = desk.tab(pdf);
		desk.focus(noteTab);
		desk.watch.noteOpenTabs();

		pdf.path = 'Books/Real analysis.pdf';
		desk.focus(pdfTab);
		expect(desk.watch.opened()).toBeNull();
	});
});

describe('OpenWatch.noteOpenTabs', () => {
	it('takes every tab as it stands, one never brought forward included', () => {
		// Called before this plugin closes tabs: whatever comes forward next
		// was open all along.
		const { desk } = Desk.withNote();
		const pdf = desk.file('Books/Analysis.pdf');
		const background = desk.tab(pdf);
		desk.watch.noteOpenTabs();

		desk.focus(background);
		expect(desk.watch.opened()).toBeNull();
	});

	it('keeps what a tab was last seen with while the tab shows nothing', () => {
		// A view is between files for a moment as it is built.
		const desk = new Desk();
		desk.focus(desk.tab(desk.file('Index.md')));
		const pdf = desk.file('Books/Analysis.pdf');
		const background = desk.unbuilt({ file: pdf.path });
		desk.watch.noteOpenTabs();

		desk.focus(background);
		desk.show(background, null);
		desk.watch.noteOpenTabs();
		desk.show(background, pdf);
		expect(desk.watch.opened()).toBeNull();
	});

	it('takes the file in front as it stands', () => {
		// Loaded with a side pane in front: the tab behind it is still what
		// a split made next is a second view of.
		const desk = new Desk();
		const pdf = desk.file('Books/Analysis.pdf');
		desk.focus(desk.tab(pdf));
		desk.focus(desk.other(false));
		desk.watch.noteOpenTabs();

		desk.openInNewTab(pdf);
		expect(desk.watch.opened()).toBeNull();
	});
});
