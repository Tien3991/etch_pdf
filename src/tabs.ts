import type { App, TFile } from 'obsidian';
import { MARKUP_VIEW_TYPES } from './actions';

/**
 * Closing a file in Obsidian once it has been handed off, for the setting
 * that asks for it.
 *
 * A tab is matched by what its state says it shows, not by its view object.
 * Obsidian builds the view of a restored tab only when that tab is first
 * looked at, so a tab in the background can show the file and have no file
 * view yet; its state names the file either way.
 *
 * Only the two view types Etch acts on are considered. A pane that merely
 * follows the file, an outline for instance, also names it in its state and
 * is not the file being open.
 */
export function closeTabsShowing(app: App, file: TFile): number {
	let closed = 0;
	for (const type of MARKUP_VIEW_TYPES) {
		for (const leaf of app.workspace.getLeavesOfType(type)) {
			if (leaf.getViewState().state?.file !== file.path) continue;
			leaf.detach();
			closed += 1;
		}
	}
	return closed;
}
