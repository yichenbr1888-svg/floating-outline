import { App, HeadingCache, MarkdownView, setIcon } from "obsidian";
import type { PanelPosition } from "./settings";

interface TreeNode {
	heading: HeadingCache;
	index: number;
	children: TreeNode[];
}

interface CmEditorView {
	scrollDOM: HTMLElement;
	lineBlockAtHeight(height: number): { from: number };
	state: { doc: { lineAt(pos: number): { number: number } } };
}

export interface PanelCallbacks {
	onPositionChange(position: PanelPosition): void;
	onMinimizedChange(minimized: boolean): void;
}

export class FloatingOutlinePanel {
	private app: App;
	private callbacks: PanelCallbacks;

	private rootEl: HTMLElement;
	private ballEl: HTMLElement;
	private headerEl: HTMLElement;
	private treeEl: HTMLElement;
	private searchInputEl: HTMLInputElement;

	private view: MarkdownView | null = null;
	private hostEl: HTMLElement | null = null;
	private headings: HeadingCache[] = [];
	private tree: TreeNode[] = [];
	private collapsed = new Set<number>();
	private collapsedByFile = new Map<string, Set<number>>();
	private query = "";
	private activeIndex = -1;
	private minimized: boolean;
	private position: PanelPosition;

	private scrollEl: HTMLElement | null = null;
	private rafPending = false;
	private scrollListener = () => this.scheduleActiveUpdate();

	constructor(app: App, callbacks: PanelCallbacks, initial: { minimized: boolean; position: PanelPosition }) {
		this.app = app;
		this.callbacks = callbacks;
		this.minimized = initial.minimized;
		this.position = { ...initial.position };

		this.rootEl = createDiv({ cls: "floating-outline" });

		this.headerEl = this.rootEl.createDiv({ cls: "fo-header" });
		this.headerEl.createSpan({ cls: "fo-title", text: "大纲" });
		const actions = this.headerEl.createDiv({ cls: "fo-actions" });

		const searchBtn = this.createButton(actions, "search", "搜索标题");
		searchBtn.addEventListener("click", () => this.toggleSearch());

		const collapseBtn = this.createButton(actions, "chevrons-down-up", "折叠全部");
		collapseBtn.addEventListener("click", () => this.collapseAll());

		const expandBtn = this.createButton(actions, "chevrons-up-down", "展开全部");
		expandBtn.addEventListener("click", () => this.expandAll());

		const minBtn = this.createButton(actions, "minus", "收起为悬浮球");
		minBtn.addEventListener("click", () => this.setMinimized(true));

		this.searchInputEl = this.rootEl.createEl("input", {
			cls: "fo-search",
			attr: { type: "text", placeholder: "搜索标题…" },
		});
		this.searchInputEl.addEventListener("input", () => {
			this.query = this.searchInputEl.value;
			this.render();
		});
		this.searchInputEl.addEventListener("keydown", (e) => {
			if (e.key === "Escape") {
				this.searchInputEl.value = "";
				this.query = "";
				this.render();
			}
		});

		this.treeEl = this.rootEl.createDiv({ cls: "fo-tree" });

		this.ballEl = createDiv({ cls: "fo-ball", attr: { "aria-label": "展开大纲" } });
		setIcon(this.ballEl, "list-tree");
		this.ballEl.addEventListener("click", () => this.setMinimized(false));

		this.headerEl.addEventListener("pointerdown", (e) => this.onDragStart(e));
	}

	private createButton(parent: HTMLElement, icon: string, label: string): HTMLButtonElement {
		const btn = parent.createEl("button", {
			cls: "fo-btn",
			attr: { type: "button", "aria-label": label },
		});
		setIcon(btn, icon);
		return btn;
	}

	attach(view: MarkdownView): void {
		if (this.view !== view) {
			this.persistCollapsed();
			this.view = view;
			this.collapsed = new Set(this.collapsedByFile.get(view.file?.path ?? "") ?? []);
			this.query = "";
			this.searchInputEl.value = "";
			this.activeIndex = -1;
		}
		if (this.hostEl && this.hostEl !== view.contentEl) {
			this.hostEl.removeClass("fo-host");
		}
		this.hostEl = view.contentEl;
		this.hostEl.addClass("fo-host");
		this.hostEl.appendChild(this.rootEl);
		this.hostEl.appendChild(this.ballEl);
		this.applyPosition();
		this.applyMinimized();
		this.refresh();
		this.setupScrollSpy();
	}

	detach(): void {
		this.teardownScrollSpy();
		this.persistCollapsed();
		this.hostEl?.removeClass("fo-host");
		this.rootEl.remove();
		this.ballEl.remove();
		this.view = null;
		this.hostEl = null;
	}

	destroy(): void {
		this.detach();
		this.collapsedByFile.clear();
	}

	refresh(): void {
		if (!this.view) return;
		const file = this.view.file;
		this.headings = file ? this.app.metadataCache.getFileCache(file)?.headings ?? [] : [];
		this.tree = this.buildTree(this.headings);
		this.render();
		this.scheduleActiveUpdate();
	}

	setPosition(position: PanelPosition): void {
		this.position = { ...position };
		this.applyPosition();
	}

	private buildTree(headings: HeadingCache[]): TreeNode[] {
		const roots: TreeNode[] = [];
		const stack: TreeNode[] = [];
		headings.forEach((heading, index) => {
			const node: TreeNode = { heading, index, children: [] };
			while (stack.length > 0 && (stack[stack.length - 1]?.heading.level ?? 0) >= heading.level) {
				stack.pop();
			}
			const parent = stack[stack.length - 1];
			if (parent) {
				parent.children.push(node);
			} else {
				roots.push(node);
			}
			stack.push(node);
		});
		return roots;
	}

	private render(): void {
		this.treeEl.empty();
		if (this.headings.length === 0) {
			this.treeEl.createDiv({ cls: "fo-empty", text: "此笔记没有标题" });
			return;
		}
		const query = this.query.trim().toLowerCase();
		if (query.length > 0) {
			this.headings.forEach((heading, index) => {
				if (heading.heading.toLowerCase().includes(query)) {
					this.treeEl.appendChild(this.createItem(heading, index, false, heading.level));
				}
			});
			if (this.treeEl.childElementCount === 0) {
				this.treeEl.createDiv({ cls: "fo-empty", text: "无匹配标题" });
			}
		} else {
			const minLevel = Math.min(...this.headings.map((h) => h.level));
			const walk = (nodes: TreeNode[]) => {
				for (const node of nodes) {
					this.treeEl.appendChild(
						this.createItem(node.heading, node.index, node.children.length > 0, minLevel)
					);
					if (node.children.length > 0 && !this.collapsed.has(node.index)) {
						walk(node.children);
					}
				}
			};
			walk(this.tree);
		}
		this.updateActiveHighlight();
	}

	private createItem(heading: HeadingCache, index: number, hasChildren: boolean, minLevel: number): HTMLElement {
		const item = createDiv({ cls: "fo-item" });
		item.dataset.index = String(index);
		item.style.paddingLeft = `${(heading.level - minLevel) * 14 + 8}px`;
		if (hasChildren) {
			const toggle = item.createSpan({ cls: "fo-toggle" });
			setIcon(toggle, "chevron-right");
			if (!this.collapsed.has(index)) toggle.addClass("is-open");
			toggle.addEventListener("click", (e) => {
				e.stopPropagation();
				this.toggleCollapse(index);
			});
		} else {
			item.createSpan({ cls: "fo-toggle is-leaf" });
		}
		item.createSpan({ cls: "fo-text", text: heading.heading });
		item.addEventListener("click", () => this.navigateTo(index));
		return item;
	}

	private toggleCollapse(index: number): void {
		if (this.collapsed.has(index)) {
			this.collapsed.delete(index);
		} else {
			this.collapsed.add(index);
		}
		this.persistCollapsed();
		this.render();
	}

	private collapseAll(): void {
		this.collapsed.clear();
		const collect = (nodes: TreeNode[]) => {
			for (const node of nodes) {
				if (node.children.length > 0) {
					this.collapsed.add(node.index);
					collect(node.children);
				}
			}
		};
		collect(this.tree);
		this.persistCollapsed();
		this.render();
	}

	private expandAll(): void {
		this.collapsed.clear();
		this.persistCollapsed();
		this.render();
	}

	private toggleSearch(): void {
		const visible = !this.searchInputEl.hasClass("is-visible");
		this.searchInputEl.toggleClass("is-visible", visible);
		if (visible) {
			this.searchInputEl.focus();
		} else {
			this.searchInputEl.value = "";
			this.query = "";
			this.render();
		}
	}

	private navigateTo(index: number): void {
		const view = this.view;
		const heading = this.headings[index];
		if (!view || !heading) return;
		const line = heading.position.start.line;
		if (view.getMode() === "preview") {
			view.previewMode.applyScroll(line);
		} else {
			const pos = { line, ch: 0 };
			view.editor.setCursor(pos);
			view.editor.scrollIntoView({ from: pos, to: pos }, true);
		}
		this.activeIndex = index;
		this.updateActiveHighlight();
	}

	private setupScrollSpy(): void {
		this.teardownScrollSpy();
		const view = this.view;
		if (!view) return;
		const selector = view.getMode() === "preview" ? ".markdown-preview-view" : ".cm-scroller";
		this.scrollEl = view.contentEl.querySelector(selector);
		if (!this.scrollEl) return;
		this.scrollEl.addEventListener("scroll", this.scrollListener, { passive: true });
		this.scheduleActiveUpdate();
	}

	private teardownScrollSpy(): void {
		this.scrollEl?.removeEventListener("scroll", this.scrollListener);
		this.scrollEl = null;
	}

	private scheduleActiveUpdate(): void {
		if (this.rafPending) return;
		this.rafPending = true;
		window.requestAnimationFrame(() => {
			this.rafPending = false;
			this.computeActive();
		});
	}

	private computeActive(): void {
		if (!this.view || !this.scrollEl || this.headings.length === 0) return;
		let topLine: number;
		if (this.view.getMode() === "preview") {
			topLine = this.view.previewMode.getScroll();
		} else {
			const cm = (this.view.editor as unknown as { cm?: CmEditorView }).cm;
			if (!cm) return;
			const block = cm.lineBlockAtHeight(cm.scrollDOM.scrollTop + 1);
			topLine = cm.state.doc.lineAt(block.from).number - 1;
		}
		let index = -1;
		for (let i = 0; i < this.headings.length; i++) {
			const heading = this.headings[i];
			if (heading && heading.position.start.line <= topLine) {
				index = i;
			} else {
				break;
			}
		}
		this.setActive(index);
	}

	private setActive(index: number): void {
		if (index === this.activeIndex) return;
		this.activeIndex = index;
		this.updateActiveHighlight();
	}

	private updateActiveHighlight(): void {
		const treeRect = this.treeEl.getBoundingClientRect();
		this.treeEl.querySelectorAll<HTMLElement>(".fo-item").forEach((el) => {
			const active = Number(el.dataset.index) === this.activeIndex;
			el.toggleClass("is-active", active);
			if (active && this.activeIndex >= 0) {
				const rect = el.getBoundingClientRect();
				if (rect.top < treeRect.top) {
					this.treeEl.scrollTop -= treeRect.top - rect.top + 4;
				} else if (rect.bottom > treeRect.bottom) {
					this.treeEl.scrollTop += rect.bottom - treeRect.bottom + 4;
				}
			}
		});
	}

	private setMinimized(minimized: boolean): void {
		this.minimized = minimized;
		this.applyMinimized();
		this.callbacks.onMinimizedChange(minimized);
	}

	private applyMinimized(): void {
		this.rootEl.toggleClass("is-hidden", this.minimized);
		this.ballEl.toggleClass("is-visible", this.minimized);
	}

	private applyPosition(): void {
		for (const el of [this.rootEl, this.ballEl]) {
			el.style.top = `${this.position.top}px`;
			el.style.right = `${this.position.right}px`;
		}
	}

	private onDragStart(e: PointerEvent): void {
		if ((e.target as HTMLElement).closest(".fo-btn")) return;
		const host = this.hostEl;
		if (!host) return;
		e.preventDefault();
		const header = this.headerEl;
		const startX = e.clientX;
		const startY = e.clientY;
		const start = { ...this.position };
		header.setPointerCapture(e.pointerId);
		const move = (ev: PointerEvent) => {
			const top = start.top + (ev.clientY - startY);
			const right = start.right - (ev.clientX - startX);
			this.position = {
				top: Math.min(Math.max(0, top), Math.max(0, host.clientHeight - 40)),
				right: Math.min(Math.max(0, right), Math.max(0, host.clientWidth - 48)),
			};
			this.applyPosition();
		};
		const up = (ev: PointerEvent) => {
			header.releasePointerCapture(ev.pointerId);
			header.removeEventListener("pointermove", move);
			header.removeEventListener("pointerup", up);
			header.removeEventListener("pointercancel", up);
			this.callbacks.onPositionChange({ ...this.position });
		};
		header.addEventListener("pointermove", move);
		header.addEventListener("pointerup", up);
		header.addEventListener("pointercancel", up);
	}

	private persistCollapsed(): void {
		const path = this.view?.file?.path;
		if (path !== undefined) {
			this.collapsedByFile.set(path, new Set(this.collapsed));
		}
	}
}