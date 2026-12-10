import { describe, expect, it, vi } from 'vitest';

// The obsidian package ships type definitions only. toggle.ts tells a view
// with a header from one without by instanceof, and draws its icon with
// setIcon, so both have to exist. The button here is the little of an
// element the module uses, recorded so a test can read it back.
const fakes = vi.hoisted(() => {
	class Button {
		readonly classes = new Set<string>();
		readonly attributes = new Map<string, string>();
		isConnected = true;
		constructor(
			private readonly header: Button[],
			public icon: string,
			readonly tap: () => void,
		) {}
		addClass(name: string): void {
			this.classes.add(name);
		}
		toggleClass(name: string, on: boolean): void {
			if (on) this.classes.add(name);
			else this.classes.delete(name);
		}
		setAttribute(name: string, value: string): void {
			this.attributes.set(name, value);
		}
		remove(): void {
			this.isConnected = false;
			const at = this.header.indexOf(this);
			if (at >= 0) this.header.splice(at, 1);
		}
	}
	class ItemView {
		/** The header's buttons, leftmost first. */
		readonly header: Button[] = [];
		addAction(icon: string, title: string, callback: () => void): Button {
			const button = new Button(this.header, icon, callback);
			button.attributes.set('aria-label', title);
			// As Obsidian does it: a new button goes in on the left.
			this.header.unshift(button);
			return button;
		}
	}
	const setIcon = (el: Button, icon: string): void => {
		el.icon = icon;
	};
	return { Button, ItemView, setIcon };
});
vi.mock('obsidian', () => ({
	ItemView: fakes.ItemView,
	setIcon: fakes.setIcon,
}));

import { OpenToggle, toggleLook } from './toggle';

type AppArg = ConstructorParameters<typeof OpenToggle>[0];
type View = InstanceType<typeof fakes.ItemView>;

const TOGGLE = 'etch-open-toggle';
const ON = 'etch-open-toggle-on';

/** The tabs of a main area, the setting, and the taps the buttons report. */
class Desk {
	readonly tabs: { view: object }[] = [];
	on = false;
	taps = 0;
	readonly toggle: OpenToggle;

	constructor() {
		const app = {
			workspace: {
				// As Obsidian does it: the walk ends at the first callback
				// that returns something.
				iterateRootLeaves: (callback: (leaf: { view: object }) => unknown) => {
					for (const tab of this.tabs) if (callback(tab)) return;
				},
			},
		};
		this.toggle = new OpenToggle(
			app as unknown as AppArg,
			() => this.on,
			() => {
				this.taps += 1;
			},
		);
	}

	/** A tab whose view has a header. */
	tab(): View {
		const view = new fakes.ItemView();
		this.tabs.push({ view });
		return view;
	}

	/** A tab Obsidian has not built: its view has no header to hold a button. */
	unbuilt(): { view: object } {
		const tab = { view: {} };
		this.tabs.push(tab);
		return tab;
	}

	close(view: View): void {
		this.tabs.splice(
			this.tabs.findIndex((tab) => tab.view === view),
			1,
		);
	}
}

function toggles(view: View): InstanceType<typeof fakes.Button>[] {
	return view.header.filter((button) => button.classes.has(TOGGLE));
}

/** What a button shows: its icon, its name, and whether it is marked as on. */
function shown(view: View): { icon: string; title?: string; active: boolean } {
	const [button] = toggles(view);
	if (!button) throw new Error('no toggle on this view');
	// Obsidian's own mark dims a tablet header's icon, so it must stay off.
	expect(button.classes.has('is-active')).toBe(false);
	return {
		icon: button.icon,
		title: button.attributes.get('aria-label'),
		active: button.classes.has(ON),
	};
}

describe('toggleLook', () => {
	it('gives each state its own icon and says the state in the name', () => {
		const on = toggleLook(true);
		const off = toggleLook(false);
		expect(on.icon).not.toBe(off.icon);
		expect(on).toEqual({ icon: 'zap', title: 'Hand off on open: on' });
		expect(off).toEqual({ icon: 'zap-off', title: 'Hand off on open: off' });
	});
});

describe('OpenToggle.sync', () => {
	it('puts one button on every tab that has a header', () => {
		const desk = new Desk();
		const views = [desk.tab(), desk.tab(), desk.tab()];
		desk.toggle.sync();

		for (const view of views) expect(toggles(view)).toHaveLength(1);
	});

	it('adds no second button on a later sync', () => {
		const desk = new Desk();
		const view = desk.tab();
		desk.toggle.sync();
		desk.toggle.sync();
		desk.toggle.sync();

		expect(toggles(view)).toHaveLength(1);
	});

	it('passes over a tab that is not built, and reaches it once it is', () => {
		const desk = new Desk();
		const first = desk.tab();
		const background = desk.unbuilt();
		const last = desk.tab();
		desk.toggle.sync();
		expect(toggles(first)).toHaveLength(1);
		expect(toggles(last)).toHaveLength(1);

		const built = new fakes.ItemView();
		background.view = built;
		desk.toggle.sync();
		expect(toggles(built)).toHaveLength(1);
	});

	it('goes in on the left of a button that was there first', () => {
		// main.ts syncs the pencil first so that it keeps its place.
		const desk = new Desk();
		const view = desk.tab();
		const pencil = view.addAction('pencil', 'Mark up with Pencil', () => {});
		desk.toggle.sync();

		expect(view.header).toHaveLength(2);
		expect(view.header[0]?.classes.has(TOGGLE)).toBe(true);
		expect(view.header[1]).toBe(pencil);
	});

	it('puts the button back when its header was rebuilt', () => {
		const desk = new Desk();
		const view = desk.tab();
		desk.toggle.sync();
		const [old] = toggles(view);
		if (!old) throw new Error('no toggle');
		// Obsidian threw the header's contents away; the element is orphaned.
		view.header.length = 0;
		old.isConnected = false;

		desk.toggle.sync();
		expect(toggles(view)).toHaveLength(1);
		expect(toggles(view)[0]).not.toBe(old);
	});

	it('takes its button off a view that is no longer in a tab', () => {
		const desk = new Desk();
		const stays = desk.tab();
		const goes = desk.tab();
		desk.toggle.sync();

		desk.close(goes);
		desk.toggle.sync();
		expect(toggles(goes)).toHaveLength(0);
		expect(toggles(stays)).toHaveLength(1);

		// And it is forgotten: the view gets a fresh button if it returns.
		desk.tabs.push({ view: goes });
		desk.toggle.sync();
		expect(toggles(goes)).toHaveLength(1);
	});

	it('shows the setting as it stands on a button it installs', () => {
		const desk = new Desk();
		desk.on = true;
		const whileOn = desk.tab();
		desk.toggle.sync();
		desk.on = false;
		const whileOff = desk.tab();
		desk.toggle.sync();

		expect(shown(whileOff)).toEqual({
			icon: 'zap-off',
			title: 'Hand off on open: off',
			active: false,
		});
		// A sync installs; it does not repaint what is already there.
		expect(shown(whileOn)).toEqual({
			icon: 'zap',
			title: 'Hand off on open: on',
			active: true,
		});
	});
});

describe('OpenToggle.refresh', () => {
	it('shows a changed setting on every button, both ways', () => {
		const desk = new Desk();
		const views = [desk.tab(), desk.tab()];
		desk.toggle.sync();

		desk.on = true;
		desk.toggle.refresh();
		for (const view of views) {
			expect(shown(view)).toEqual({
				icon: 'zap',
				title: 'Hand off on open: on',
				active: true,
			});
		}

		desk.on = false;
		desk.toggle.refresh();
		for (const view of views) {
			expect(shown(view)).toEqual({
				icon: 'zap-off',
				title: 'Hand off on open: off',
				active: false,
			});
		}
	});
});

describe('a tap on the button', () => {
	it('is reported once, and changes nothing by itself', () => {
		// The setting is the plugin's to change; the button only asks.
		const desk = new Desk();
		const view = desk.tab();
		desk.toggle.sync();
		const before = shown(view);

		toggles(view)[0]?.tap();
		expect(desk.taps).toBe(1);
		expect(shown(view)).toEqual(before);
	});
});

describe('OpenToggle.dispose', () => {
	it('removes every button', () => {
		const desk = new Desk();
		const views = [desk.tab(), desk.tab()];
		desk.toggle.sync();

		desk.toggle.dispose();
		for (const view of views) expect(toggles(view)).toHaveLength(0);

		// A sync afterwards starts over, with one button each.
		desk.toggle.sync();
		for (const view of views) expect(toggles(view)).toHaveLength(1);
	});
});
