import { App, PluginSettingTab, Setting, SettingDefinitionItem } from "obsidian";
import type FloatingOutlinePlugin from "./main";

export interface PanelPosition {
	top: number;
	right: number;
}

export interface FloatingOutlineSettings {
	autoHideNativeOutline: boolean;
	minimized: boolean;
	position: PanelPosition;
}

export const DEFAULT_SETTINGS: FloatingOutlineSettings = {
	autoHideNativeOutline: true,
	minimized: false,
	position: { top: 80, right: 16 },
};

export class FloatingOutlineSettingTab extends PluginSettingTab {
	plugin: FloatingOutlinePlugin;

	constructor(app: App, plugin: FloatingOutlinePlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "自动隐藏原生大纲",
				desc: "启用后移除右侧边栏的原生大纲面板，禁用插件时自动恢复。",
				control: {
					type: "toggle",
					key: "autoHideNativeOutline",
				},
			},
			{
				name: "重置面板位置",
				desc: "将悬浮面板移回右上角默认位置。",
				action: () => {
					void this.plugin.resetPanelPosition();
				},
			},
		];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === "autoHideNativeOutline") {
			this.plugin.settings.autoHideNativeOutline = value === true;
			await this.plugin.saveSettings();
			this.plugin.applyNativeOutlineVisibility();
		}
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("自动隐藏原生大纲")
			.setDesc("启用后移除右侧边栏的原生大纲面板，禁用插件时自动恢复。")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoHideNativeOutline)
					.onChange(async (value) => {
						this.plugin.settings.autoHideNativeOutline = value;
						await this.plugin.saveSettings();
						this.plugin.applyNativeOutlineVisibility();
					})
			);

		new Setting(containerEl)
			.setName("重置面板位置")
			.setDesc("将悬浮面板移回右上角默认位置。")
			.addButton((button) =>
				button.setButtonText("重置").onClick(async () => {
					await this.plugin.resetPanelPosition();
				})
			);
	}
}