import { App, FileView, TFile, View, WorkspaceLeaf } from 'obsidian';

/**
 * What a tab shows, whether or not its view has been built. Obsidian builds
 * the view of a background tab only when the tab is first looked at; until
 * then the tab's saved state is all that names its file. A path comes back
 * for a file the vault cannot find at the moment.
 */
function fileShownBy(app: App, leaf: WorkspaceLeaf): TFile | string | null {
	const { view } = leaf;
	if (view instanceof FileView) return view.file;
	if (!leaf.isDeferred) return null;
	const path = leaf.getViewState().state?.file;
	if (typeof path !== 'string') return null;
	const file = app.vault.getAbstractFileByPath(path);
	return file instanceof TFile ? file : path;
}

/**
 * Telling a file being opened from a file being looked at again, for the
 * setting that hands a PDF off as it opens. This fork's addition.
 *
 * Obsidian has no "opened" event. What it reports is the tab or the file in
 * front changing, and that also happens on a switch to a tab that has shown
 * its file for an hour, and for the tab Obsidian restores as it launches.
 * Handing off on those would turn an open PDF into a trap: every visit to
 * its tab would leave Obsidian, and a relaunch while the user is in the
 * viewer would send them straight back out.
 *
 * So a file counts as opened only when two things change together: the file
 * in front, and the file its tab was last seen with. The first alone is a
 * switch between tabs. The second alone is a second view of the file already
 * in front, a split of its tab for one.
 */
export class OpenWatch {
	/**
	 * The file each tab was last seen with. A path stands in for a file that
	 * could not be looked up when its tab was noted; otherwise the file
	 * object is kept, since that survives a rename and a path does not.
	 */
	private readonly shown = new WeakMap<WorkspaceLeaf, TFile | string>();
	/** The file in front when this last looked. */
	private front: TFile | null = null;
	private noted = false;

	constructor(private readonly app: App) {}

	/**
	 * Takes the tabs as they stand, so that none of them reads as an open
	 * later. Nothing counts as opened before the first call: a plugin loads
	 * ahead of the workspace, and Obsidian reports the tab it restored
	 * before it runs any plugin's ready callback (read from Obsidian 1.15.1).
	 *
	 * A tab that shows nothing just now keeps what it was last seen with. A
	 * view can be between files when this runs, and forgetting its tab would
	 * make the file it is about to show look newly opened.
	 */
	noteOpenTabs(): void {
		const { workspace } = this.app;
		// Obsidian ends this walk at the first callback that returns
		// something, so this one returns nothing.
		workspace.iterateAllLeaves((leaf) => {
			const shown = fileShownBy(this.app, leaf);
			if (shown !== null) this.shown.set(leaf, shown);
		});
		this.front = workspace.getActiveFile();
		this.noted = true;
	}

	/**
	 * The file that has just been opened in the tab in front, if any. Safe
	 * to ask on every workspace event and more than once for the same one:
	 * what it sees is recorded as it answers, so one open says yes once.
	 *
	 * Everything is read from the workspace, not from an event, because the
	 * events also fire for files that are not the tab's own: a card selected
	 * on a canvas, a file moved through with the keyboard in the file list.
	 */
	opened(): TFile | null {
		if (!this.noted) return null;
		const view = this.app.workspace.getActiveViewOfType(View);
		// A side pane has the focus, or a tab whose view is not built yet.
		// Neither says anything about what the tabs show.
		if (!view?.navigation) return null;
		if (!(view instanceof FileView)) {
			// An empty tab, or a graph: no file is in front, and this tab
			// has let go of whatever it showed before.
			this.front = null;
			this.shown.delete(view.leaf);
			return null;
		}
		const { file } = view;
		// A file view is without a file for a moment as it is built, and an
		// event can land in that moment. Its tab still stands for what it
		// was last seen with, and the file in front has not been replaced.
		if (!file) return null;
		const changed = file !== this.front;
		this.front = file;
		const before = this.shown.get(view.leaf);
		this.shown.set(view.leaf, file);
		const arrived = before !== file && before !== file.path;
		return changed && arrived ? file : null;
	}
}
