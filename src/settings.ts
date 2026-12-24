import {
	App,
	Platform,
	PluginSettingTab,
	SettingDefinitionItem,
} from 'obsidian';
import type EtchPlugin from './main';
import { ROUTE_LABELS, RouteId, isRouteId, normalizeLimitMb } from './routes';

export interface EtchSettings {
	route: RouteId;
	/**
	 * With the Preview route, a file larger than this many megabytes goes to
	 * the Files viewer instead. 0 is no limit, which is what this fork did
	 * before the setting existed; upstream fixes the line at 4 MiB.
	 */
	previewLimitMb: number;
	/**
	 * Hand a PDF off as soon as it is opened, with no tap on the pencil. This
	 * fork's addition; off is upstream's behavior, where only a tap starts a
	 * handoff.
	 */
	handoffOnOpen: boolean;
	/**
	 * Close the tabs showing a file once it has been handed off. This fork's
	 * addition; off is upstream's behavior, where the file stays open.
	 */
	closeAfterHandoff: boolean;
	debugLogging: boolean;
}

export const DEFAULT_SETTINGS: EtchSettings = {
	route: 'shareddocuments',
	previewLimitMb: 0,
	handoffOnOpen: false,
	closeAfterHandoff: false,
	debugLogging: false,
};

export class EtchSettingTab extends PluginSettingTab {
	plugin: EtchPlugin;

	constructor(app: App, plugin: EtchPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: '',
				searchable: false,
				visible: !(Platform.isIosApp && Platform.isTablet),
				render: (setting) => {
					setting.settingEl.addClass('etch-platform-note');
					setting.setDesc(
						'Etch requires an iPad. It opens vault PDFs and images for Apple Pencil markup.',
					);
				},
			},
			{
				name: 'Handoff route',
				desc: createFragment((fragment) => {
					fragment.createDiv({
						text: 'Files viewer (default): opens the file in the Files viewer. Tap Markup, then the check mark to save before returning.',
					});
					fragment.createDiv({
						text: 'Preview: opens the file directly in Preview, unless it is over the size limit below. Preview can lose markup on long PDFs, so check that your ink was saved, or set a limit that sends those to the Files viewer.',
					});
				}),
				control: {
					type: 'dropdown',
					key: 'route',
					defaultValue: DEFAULT_SETTINGS.route,
					options: ROUTE_LABELS,
				},
			},
			{
				name: 'Size limit for Preview',
				desc: 'In megabytes. With the Preview route, a file larger than this opens in the Files viewer instead. 0 means no limit.',
				control: {
					type: 'number',
					key: 'previewLimitMb',
					defaultValue: DEFAULT_SETTINGS.previewLimitMb,
					min: 0,
					step: 'any',
					placeholder: 'No limit',
				},
			},
			{
				name: 'Hand off on open',
				desc: 'When on, a PDF is handed off as soon as you open it, with no tap on the pencil. Switching to a tab that already shows it, or restarting Obsidian, does not hand it off again; the pencil still does. Images wait for the pencil. The bolt in each tab header turns this on and off too.',
				control: {
					type: 'toggle',
					key: 'handoffOnOpen',
					defaultValue: DEFAULT_SETTINGS.handoffOnOpen,
				},
			},
			{
				name: 'Close file after handoff',
				desc: 'When on, the tabs showing the file in Obsidian close as it opens for markup. When off, the file stays open in Obsidian.',
				control: {
					type: 'toggle',
					key: 'closeAfterHandoff',
					defaultValue: DEFAULT_SETTINGS.closeAfterHandoff,
				},
			},
			{
				name: 'Debug logging',
				desc: 'Write a verbose log to the plugin folder and enable the Verify last handoff command. When off, errors go to the console only.',
				control: {
					type: 'toggle',
					key: 'debugLogging',
					defaultValue: DEFAULT_SETTINGS.debugLogging,
				},
			},
		];
	}

	getControlValue(key: string): unknown {
		return this.plugin.settings[key as keyof EtchSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === 'route') {
			if (!isRouteId(value)) return;
			this.plugin.settings.route = value;
		} else if (key === 'previewLimitMb') {
			this.plugin.settings.previewLimitMb = normalizeLimitMb(value);
		} else if (key === 'handoffOnOpen') {
			this.plugin.settings.handoffOnOpen = value === true;
			// The switch in the tab headers shows the same setting.
			this.plugin.openToggle.refresh();
		} else if (key === 'closeAfterHandoff') {
			this.plugin.settings.closeAfterHandoff = value === true;
		} else if (key === 'debugLogging') {
			const enabled = value === true;
			this.plugin.settings.debugLogging = enabled;
			this.plugin.log.setEnabled(enabled);
		} else {
			// An unknown key means nothing changed; do not write data.json.
			return;
		}
		await this.plugin.saveSettings();
	}
}
