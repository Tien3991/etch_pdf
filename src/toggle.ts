import { App, ItemView, setIcon } from 'obsidian';

/**
 * A header button that turns "Hand off on open" on and off without a trip to
 * the settings. This fork's addition.
 *
 * The pencil sits on the files it can hand off. This button sits on every
 * tab, because it is wanted before the PDF is open: on the note whose link
 * is about to be tapped, or on the empty tab the last handoff left behind.
 */

const TOGGLE_CLASS = 'etch-open-toggle';
/** On the button while the setting is on. styles.css colours the bolt by it. */
const ON_CLASS = 'etch-open-toggle-on';

/**
 * How the button reads in each state. There is no hover on an iPad, so the
 * button has to say it without words: a bolt, struck through when off, as
 * on a camera's flash control. styles.css adds the accent colour when on.
 */
export function toggleLook(on: boolean): { icon: string; title: string } {
	return on
		? { icon: 'zap', title: 'Hand off on open: on' }
		: { icon: 'zap-off', title: 'Hand off on open: off' };
}

export class OpenToggle {
	/**
	 * The buttons this plugin created, keyed by the view holding each one,
	 * for the reasons the pencil's map gives: presence is this map and not a
	 * DOM query, and a button whose header was rebuilt reads as absent.
	 */
	private readonly installed = new Map<ItemView, HTMLElement>();

	constructor(
		private readonly app: App,
		private readonly isOn: () => boolean,
		private readonly onTap: () => void,
	) {}

	/**
	 * Brings the buttons in line with the tabs that are open. A tab whose
	 * view Obsidian has not built yet has no header to hold one; it gets its
	 * button on the sync that follows its being built.
	 */
	sync(): void {
		const wanted = new Set<ItemView>();
		// Obsidian ends this walk at the first callback that returns
		// something, so this one returns nothing.
		this.app.workspace.iterateRootLeaves((leaf) => {
			if (leaf.view instanceof ItemView) wanted.add(leaf.view);
		});

		for (const [view, el] of this.installed) {
			if (wanted.has(view) && el.isConnected) continue;
			el.remove();
			this.installed.delete(view);
		}
		for (const view of wanted) {
			if (this.installed.has(view)) continue;
			this.installed.set(view, this.install(view));
		}
	}

	/** Shows the setting as it now stands on every button. */
	refresh(): void {
		for (const el of this.installed.values()) this.show(el);
	}

	dispose(): void {
		for (const el of this.installed.values()) el.remove();
		this.installed.clear();
	}

	private install(view: ItemView): HTMLElement {
		const look = toggleLook(this.isOn());
		const el = view.addAction(look.icon, look.title, () => {
			this.onTap();
		});
		el.addClass(TOGGLE_CLASS);
		this.show(el);
		return el;
	}

	/**
	 * The icon, the accessible name and the class an "on" bolt is coloured
	 * by. All three are set here and nowhere else, so a button just
	 * installed and a button refreshed cannot come to differ. Obsidian's own
	 * mark for a button that is on, `is-active`, is not used: in a tablet
	 * header it dims the icon, which reads as off.
	 */
	private show(el: HTMLElement): void {
		const on = this.isOn();
		const look = toggleLook(on);
		setIcon(el, look.icon);
		el.setAttribute('aria-label', look.title);
		el.toggleClass(ON_CLASS, on);
	}
}
