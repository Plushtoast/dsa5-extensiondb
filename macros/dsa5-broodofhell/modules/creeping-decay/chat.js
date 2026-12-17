import {
    FLAG_KEY,
    MODULE_ID,
    TEMPLATES,
} from "./config.js";
import CreepingDecayDialog from "./dialog.js";
import { toRoman } from "./rules.js";

const { loadTemplates, renderTemplate } = foundry.applications.handlebars;

export default class CreepingDecayChat {
    static loadTemplates() {
        return loadTemplates([TEMPLATES.card, TEMPLATES.dialog, TEMPLATES.daemonRot]);
    }

    static #buildGMChatData(content, flags = {}) {
        const chatData = game.dsa5?.apps?.DSA5_Utility?.chatDataSetup(content, "gm") ?? { content };
        chatData.whisper = ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
        chatData.blind = false;
        if (Object.keys(flags).length) {
            chatData.flags = foundry.utils.mergeObject(chatData.flags ?? {}, flags, { inplace: false });
        }
        return chatData;
    }

    static async #renderTemplate(template, data) {
        const content = await renderTemplate(template, data);
        if (!content?.trim()) {
            console.error(`${MODULE_ID} | Template "${template}" rendered empty content.`);
            return null;
        }
        return content;
    }

    static #stageCardContext({ actorName, stage, appearanceChange, applied, chosen }) {
        return {
            actorName,
            stageRoman: toRoman(stage),
            appearanceChange,
            applied,
            chosen,
        };
    }

    static async #postGMCard(template, data, flags = {}) {
        const content = await this.#renderTemplate(template, data);
        if (!content) return null;
        return ChatMessage.create(this.#buildGMChatData(content, flags));
    }

    static postStageSelection(actor, stage, appearanceChange) {
        const state = {
            actorUuid: actor.uuid,
            actorName: actor.name,
            stage,
            appearanceChange,
            applied: false,
            chosen: null,
        };

        return this.#postGMCard(
            TEMPLATES.card,
            this.#stageCardContext(state),
            { [MODULE_ID]: { [FLAG_KEY]: state } }
        );
    }

    static async markApplied(message, chosenName) {
        const flag = message.getFlag(MODULE_ID, FLAG_KEY);
        if (!flag || flag.applied) return;

        const updatedState = {
            ...flag,
            applied: true,
            chosen: chosenName,
        };

        const content = await this.#renderTemplate(
            TEMPLATES.card,
            this.#stageCardContext(updatedState)
        );
        if (!content) return;

        await message.update({
            content,
            [`flags.${MODULE_ID}.${FLAG_KEY}`]: updatedState,
        });
    }

    static postDaemonRot(actor, { missing, diseaseName }) {
        return this.#postGMCard(TEMPLATES.daemonRot, {
            actorName: actor.name,
            missing,
            diseaseName,
        });
    }

    static bindChatMessage(message, html) {
        const flag = message.getFlag(MODULE_ID, FLAG_KEY);
        if (!flag || flag.applied || !game.user.isGM) return;

        const openButton = html.querySelector(".creeping-decay-open-dialog");
        if (!openButton) return;

        openButton.addEventListener("click", (ev) => {
            ev.preventDefault();
            CreepingDecayDialog.open(message, {
                onApplied: (itemName) => this.markApplied(message, itemName),
            });
        });
    }
}
