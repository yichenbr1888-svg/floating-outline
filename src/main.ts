import { MarkdownView, Plugin, TFile } from "obsidian";
import { FloatingOutlinePanel } from "./panel";
import {
	DEFAULT_SETTINGS,
	FloatingOutlineSettings,
	FloatingOutlineSettingTab,
} from "./settings";

export default class FloatingOutlinePlugin extends Plugin {
	settings: FloatingOutlineSettings;
	private panel: FloatingOutlinePanel | null = null;
	private panelVisible = true;
	private detachedNativeOutline = false;
	private refreshTimer: number | null = null;

	async onload() {
		await this.loadSettings();

		this.panel = new FloatingOutlinePanel(
			this.app,
			{
				onPositionChange: (position) => {
					this.settings.position = position;
					void this.saveSettings();
				},
				onMinimizedChange: (minimized) => {
					this.settings.minimized = minimized;
					void this.saveSettings();
				},
			},
			{ minimized: this.settings.minimized, position: this.settings.position }
		);

		this.addSettingTab(new FloatingOutlineSettingTab(this.app, this));

		this.addRibbonIcon("list-tree", "悬浮大纲", () => this.togglePanel());

		this.addCommand({
			id: "toggle-panel",
			name: "显示/隐藏悬浮大纲",
			callback: () => this.togglePanel(),
		});

		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => this.syncPanel())
		);
		this.registerEvent(
			this.app.workspace.on("layout-change", () => this.syncPanel())
		);
		this.registerEvent(
			this.app.metadataCache.on("changed", (file) => this.scheduleRefresh(file))
		);

		this.app.workspace.onLayoutReady(() => {
			if (this.settings.autoHideNativeOutline) {
				this.hideNativeOutline();
			}
			this.syncPanel();
		});
	}

	onunload() {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		this.panel?.destroy();
		this.panel = null;
		this.restoreNativeOutline();
	}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<FloatingOutlineSettings>
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	applyNativeOutlineVisibility(): void {
		if (this.settings.autoHideNativeOutline) {
			this.hideNativeOutline();
		} else {
			this.restoreNativeOutline();
		}
	}

	async resetPanelPosition(): Promise<void> {
		this.settings.position = { ...DEFAULT_SETTINGS.position };
		this.panel?.setPosition(this.settings.position);
		await this.saveSettings();
	}

	private togglePanel(): void {
		this.panelVisible = !this.panelVisible;
		this.syncPanel();
	}

	private syncPanel(): void {
		if (!this.panel) return;
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view || !this.panelVisible) {
			this.panel.detach();
			return;
		}
		this.panel.attach(view);
	}

	private scheduleRefresh(file: TFile): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view || view.file?.path !== file.path) return;
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
		}
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			this.panel?.refresh();
		}, 200);
	}

	private hideNativeOutline(): void {
		const leaves = this.app.workspace.getLeavesOfType("outline");
		if (leaves.length === 0) return;
		this.detachedNativeOutline = true;
		for (const leaf of leaves) {
			leaf.detach();
		}
	}

	private restoreNativeOutline(): void {
		if (!this.detachedNativeOutline) return;
		this.detachedNativeOutline = false;
		const leaf = this.app.workspace.getRightLeaf(false);
		void leaf?.setViewState({ type: "outline", active: false });
	}
}