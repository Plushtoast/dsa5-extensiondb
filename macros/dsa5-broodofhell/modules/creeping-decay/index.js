import CreepingDecayChat from "./chat.js";
import {
    FLAG_LAST_STAGE,
    MAX_STAGE,
    MODULE_ID,
    SETTING_ENABLED,
    STATUS_ID,
} from "./config.js";
import {
    applyDaemonRot,
    canAutomateCreepingDecay,
    degradeAppearance,
    getCreepingDecayLevel,
    isCriticalAttack,
    isDemon,
    isDemonicSpellOrInvocatio,
    requestWillpowerCheck,
} from "./rules.js";

const processingEffects = new Set();
const processedTriggers = new Set();

function claimTrigger(key) {
    if (processedTriggers.has(key)) return false;
    processedTriggers.add(key);
    return true;
}

function resolveSpeakerActor(...speakers) {
    const getSpeaker = game.dsa5?.apps?.DSA5_Utility?.getSpeaker;
    for (const speaker of speakers) {
        if (!speaker) continue;
        const actor = getSpeaker?.(speaker) || ChatMessage.getSpeakerActor(speaker);
        if (actor) return actor;
    }
    return null;
}

async function syncEffectStage(effect) {
    if (!canAutomateCreepingDecay()) return;
    if (effect.parent?.documentName !== "Actor") return;
    if (!effect.statuses?.has(STATUS_ID)) return;
    if (processingEffects.has(effect.uuid)) return;

    const currentStage = Math.min(
        MAX_STAGE,
        Math.max(0, Number(effect.system?.condition?.value) || 0)
    );
    const lastStage = Number(effect.getFlag(MODULE_ID, FLAG_LAST_STAGE)) || 0;
    if (currentStage === lastStage) return;

    processingEffects.add(effect.uuid);
    try {
        await effect.setFlag(MODULE_ID, FLAG_LAST_STAGE, currentStage);

        if (currentStage > lastStage) {
            const actor = effect.parent;
            for (let stage = lastStage + 1; stage <= currentStage; stage++) {
                const appearanceChange = stage >= 2 ? await degradeAppearance(actor) : null;
                await CreepingDecayChat.postStageSelection(actor, stage, appearanceChange);
            }
        }
    } finally {
        processingEffects.delete(effect.uuid);
    }
}

async function onRollRequestResult({ actorId, result, state }) {
    if (!canAutomateCreepingDecay()) return;
    const flow = state?.flowContext;
    if (flow?.type !== STATUS_ID) return;
    if (!["failure", "botch"].includes(result?.status)) return;

    const actor = game.actors.get(actorId);
    if (!actor) return;

    if (flow.atMaxStage || getCreepingDecayLevel(actor) >= MAX_STAGE) {
        const rotResult = await applyDaemonRot(actor);
        await CreepingDecayChat.postDaemonRot(actor, rotResult);
        return;
    }

    await actor.addCondition(STATUS_ID, 1, false, false);
}

function handleSpellBotchMessage(message) {
    const { preData, postData } = message.flags.data;
    if (Number(postData.successLevel) > -2) return;
    if (!isDemonicSpellOrInvocatio(preData.source)) return;

    const actor = resolveSpeakerActor(message.speaker, preData.extra?.speaker);
    if (!actor || isDemon(actor)) return;
    if (!claimTrigger(`botch:${message.id}`)) return;

    void requestWillpowerCheck(actor, { reason: preData.source.name });
}

function handleOpposedResultMessage(message) {
    const opposedMeta = message.flags.dsa5.opposedMeta;
    const opposeData = message.flags?.opposeData;
    if (opposeData?.winner !== "attacker") return;

    const attackerMsg = opposedMeta.attackerMessageId
        ? game.messages.get(opposedMeta.attackerMessageId)
        : null;
    const preData = attackerMsg?.flags?.data?.preData;
    const postData = attackerMsg?.flags?.data?.postData;
    if (!isCriticalAttack(preData, postData)) return;

    const attackerActor = resolveSpeakerActor(
        opposeData.speakerAttack,
        postData?.speaker,
        attackerMsg?.speaker
    );
    const defenderActor = resolveSpeakerActor(opposeData.speakerDefend);
    if (!attackerActor || !defenderActor || !isDemon(attackerActor) || isDemon(defenderActor)) {
        return;
    }

    const triggerKey = `opposed:${opposedMeta.attackerMessageId ?? message.id}:${defenderActor.uuid}`;
    if (!claimTrigger(triggerKey)) return;

    void requestWillpowerCheck(defenderActor, {
        reason: _loc("BROODOFHELL.creepingDecay.reasonDemonCrit", { demon: attackerActor.name }),
    });
}

function onChatMessage(message) {
    if (!canAutomateCreepingDecay()) return;

    if (message.flags?.dsa5?.opposedMeta?.kind === "opposed-result") {
        handleOpposedResultMessage(message);
        return;
    }

    if (message.flags?.data?.preData && message.flags?.data?.postData) {
        handleSpellBotchMessage(message);
    }
}

export function initCreepingDecay() {
    game.settings.register(MODULE_ID, SETTING_ENABLED, {
        name: "BROODOFHELL.settings.enableCreepingDecay.name",
        hint: "BROODOFHELL.settings.enableCreepingDecay.hint",
        scope: "world",
        config: true,
        default: true,
        type: Boolean,
    });
}

export function bindCreepingDecay() {
    CreepingDecayChat.loadTemplates();

    const mod = game.modules.get(MODULE_ID);
    if (mod) {
        mod.api = {
            ...mod.api,
            triggerCreepingDecayCheck: requestWillpowerCheck,
            getCreepingDecayLevel,
            isDemon,
        };
    }

    Hooks.on("createChatMessage", onChatMessage);
    Hooks.on("updateChatMessage", onChatMessage);
    Hooks.on("dsa5.rollRequestResult", onRollRequestResult);
    Hooks.on("createActiveEffect", (effect) => void syncEffectStage(effect));
    Hooks.on("updateActiveEffect", (effect) => void syncEffectStage(effect));
    Hooks.on("renderChatMessageHTML", (message, html) =>
        CreepingDecayChat.bindChatMessage(message, html)
    );
}
