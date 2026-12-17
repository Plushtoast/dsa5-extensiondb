import {
    FLAG_KEY,
    MODULE_ID,
    TEMPLATES,
} from "./config.js";
import {
    applyDisadvantageByName,
    locDisadvantage,
    resolveStageDisadvantages,
    toRoman,
} from "./rules.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class CreepingDecayDialog extends HandlebarsApplicationMixin(ApplicationV2) {
    #busy = false;

    static PARTS = {
        content: {
            template: TEMPLATES.dialog,
            scrollable: [".scrollable"],
        },
    };

    static DEFAULT_OPTIONS = {
        classes: ["dsa5", "creeping-decay-dialog"],
        window: {
            title: "CONDITION.creepingDecay",
            resizable: true,
            contentClasses: ["standard-form"],
        },
        position: { width: 540, height: "auto" },
        actions: {
            selectDisadvantage: this.#onSelectDisadvantage,
        },
    };

    static #dialogId(message) {
        return `creeping-decay-dialog-${message.id}`;
    }

    constructor(message, { onApplied, ...options } = {}) {
        super({ id: CreepingDecayDialog.#dialogId(message), ...options });
        this.message = message;
        this.onApplied = onApplied;
    }

    static open(message, options = {}) {
        const existing = foundry.applications.instances.get(this.#dialogId(message));
        if (existing) {
            existing.bringToFront();
            return existing;
        }

        const dialog = new this(message, options);
        dialog.render({ force: true });
        return dialog;
    }

    get #flag() {
        return this.message.getFlag(MODULE_ID, FLAG_KEY);
    }

    get title() {
        const flag = this.#flag;
        if (!flag) return _loc("CONDITION.creepingDecay");
        return _loc("BROODOFHELL.creepingDecay.dialogTitle", {
            stage: toRoman(flag.stage),
            actor: flag.actorName ?? "",
        });
    }

    #setChoicesDisabled(disabled) {
        const buttons = this.element?.querySelectorAll(".creeping-decay-choice") ?? [];
        for (const btn of buttons) btn.disabled = disabled;
    }

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        const flag = this.#flag ?? {};
        const actor = flag.actorUuid ? await fromUuid(flag.actorUuid) : null;

        return {
            ...context,
            stageRoman: toRoman(flag.stage),
            appearanceChange: flag.appearanceChange ?? null,
            choices: await resolveStageDisadvantages(flag.stage, actor),
        };
    }

    static async #onSelectDisadvantage(_event, target) {
        if (!game.user.isGM || this.#busy) return;

        const flag = this.#flag;
        if (!flag || flag.applied) {
            await this.close();
            return;
        }

        const disadvantageKey = target.dataset.disadvantageKey;
        if (!disadvantageKey) return;

        this.#busy = true;
        this.#setChoicesDisabled(true);

        let applied = false;
        try {
            const actor = await fromUuid(flag.actorUuid);
            if (!actor) {
                ui.notifications.warn(_loc("BROODOFHELL.creepingDecay.actorNotFound"));
                return;
            }

            const result = await applyDisadvantageByName(actor, locDisadvantage(disadvantageKey));
            if (!result.applied) return;

            applied = true;
            await this.onApplied?.(result.itemName);
            await this.close();
        } finally {
            this.#busy = false;
            if (!applied) this.#setChoicesDisabled(false);
        }
    }
}
