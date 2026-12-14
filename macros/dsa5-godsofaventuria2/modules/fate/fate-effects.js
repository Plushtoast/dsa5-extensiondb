import { DSA5GodsMenuConfig, REGEN_BLESSING_CONFIG } from './config.js';
import { DiceDSA5, DSA5_Utility } from './dsa5-api.js';
import { promptManualConditions } from './fate-dialogs.js';

export const DEMON_SCHIP_REGEN_ID = 'demonSchipRegen';
const REGEN_BLESSING_QUERY = `${DSA5GodsMenuConfig.MODULE_ID}.applyRegenBlessing`;
const XELEDON_ROLL_QUERY = `${DSA5GodsMenuConfig.MODULE_ID}.applyXeledonRollUpdate`;
const pendingRegenBlessings = new Set();
const pendingXeledonUpdates = new Set();

const DEMON_REMOVALS = {
    Amazeroth: { auto: ['confused'] },
    Heskatet: { auto: ['confused'] },
    Aphasmayra: { auto: ['paralysed'] },
    Lolgramoth: { auto: ['paralysed'] },
    Aphestadil: { auto: ['stunned'] },
    Charyptoroth: { auto: ['stunned'] },
    Belhalhar: { auto: ['inpain'] },
    Belkelel: { auto: ['inpain'] },
    Blakharaz: { auto: ['feared'] },
    Thargunitoth: { auto: ['feared'] },
    Agrimoth: { auto: ['heat'] },
    Nagrach: { auto: ['cold'] },
    Mishkara: { auto: ['sick', 'poisoned'], manualLevels: 3 },
    Asfaloth: { manualLevels: 3 },
    Tasfarel: { manualLevels: 3 },
};

function verifyCasterPermission(casterId, key, user = game.user) {
    if (!user) return false;
    const caster = game.actors.get(casterId);
    if (!caster) return false;
    if (!user.isGM && !caster.testUserPermission(user, 'OWNER')) return false;
    return DSA5GodsMenuConfig.getSpecialSchip(caster, key).current > 0;
}

async function delegateToGM(queryName, localFn, payload) {
    if (game.user.isGM) return localFn(payload);

    const activeGM = game.users.activeGM;
    if (!activeGM) return { ok: false, reason: 'noGM' };

    try {
        return await activeGM.query(queryName, payload);
    } catch {
        return { ok: false, reason: 'noGM' };
    }
}

export function getDemonConditionRemovals(specialKey) {
    const entry = DEMON_REMOVALS[specialKey];
    return {
        autoConditions: [...(entry?.auto || [])],
        manualLevels: entry?.manualLevels || 0,
    };
}

export async function prepareDemonConditionRemovals(actor, specialKey) {
    const { autoConditions, manualLevels } = getDemonConditionRemovals(specialKey);
    let manualReductions = {};

    if (manualLevels > 0) {
        const availableConditions = [];
        for (const effect of actor.effects) {
            const statusId = Array.from(effect.statuses)[0];
            if (statusId && statusId !== DEMON_SCHIP_REGEN_ID && !autoConditions.includes(statusId)) {
                availableConditions.push({
                    id: statusId,
                    name: effect.name,
                    value: DSA5GodsMenuConfig.getConditionLevel(effect),
                    img: effect.img || effect.icon,
                });
            }
        }

        if (availableConditions.length > 0) {
            const result = await promptManualConditions(actor, availableConditions, manualLevels);
            if (result === null) {
                ui.notifications.warn(_loc('GodsMenu.FateTab.ActionCancelled'));
                return null;
            }
            manualReductions = result;
        }
    }

    return { conditionsToRemove: autoConditions, manualReductions };
}

export function formatDemonConditionRemovalsHtml(actor, autoConditions = [], manualReductions = {}) {
    if (!actor) return '';

    const entries = [];
    for (const cond of (autoConditions || [])) {
        const effect = actor.hasCondition?.(cond);
        if (!effect) continue;
        const amount = DSA5GodsMenuConfig.getConditionLevel(effect);
        entries.push(`${foundry.utils.escapeHTML(effect.name)} (-${amount})`);
    }

    for (const [id, amount] of Object.entries(manualReductions || {})) {
        if (amount <= 0) continue;
        const name = actor.effects.find((e) => Array.from(e.statuses).includes(id))?.name || id;
        entries.push(`${foundry.utils.escapeHTML(name)} (-${amount})`);
    }

    if (!entries.length) return '';
    return `<p>${_loc('GodsMenu.FateTab.RemovedConditionsChat', { list: entries.join(', ') })}</p>`;
}

export async function applyDemonConditionRemovals(actor, autoConditions = [], manualReductions = {}) {
    for (const cond of autoConditions) {
        const effect = actor.hasCondition(cond);
        if (effect) {
            const amount = DSA5GodsMenuConfig.getConditionLevel(effect);
            await actor.removeCondition(cond, amount, false);
            ui.notifications.info(_loc('GodsMenu.FateTab.ConditionRemovedFull', { name: effect.name }));
        }
    }

    for (const [id, amount] of Object.entries(manualReductions)) {
        if (amount > 0) {
            const effectName = actor.effects.find((e) => Array.from(e.statuses).includes(id))?.name || id;
            await actor.removeCondition(id, amount, false);
            ui.notifications.info(_loc('GodsMenu.FateTab.ConditionRemovedPartial', { name: effectName, amount }));
        }
    }
}

export async function applyDemonSchipRegen(actor) {
    if (!actor?.addCondition) return;
    await actor.addCondition(DEMON_SCHIP_REGEN_ID, 1, false, false);
}

export async function clearDemonSchipRegen(actor) {
    if (!actor?.hasCondition?.(DEMON_SCHIP_REGEN_ID)) return;
    await actor.removeCondition(DEMON_SCHIP_REGEN_ID, 0, false, true);
}

async function executeRegenBlessingUpdates({ key, casterId, messageId, allocations }, { user } = {}) {
    const cfg = REGEN_BLESSING_CONFIG[key];
    if (!cfg || !Array.isArray(allocations)) return { ok: false, reason: 'invalid' };
    if (!verifyCasterPermission(casterId, key, user)) return { ok: false, reason: 'unauthorized' };

    const lockKey = `${messageId}:${key}`;
    if (pendingRegenBlessings.has(lockKey)) return { ok: false, reason: 'alreadyUsed' };
    pendingRegenBlessings.add(lockKey);

    try {
        const msg = game.messages.get(messageId);
        if (!msg || msg.flags?.dsa5?.rollRequest?.finalized) return { ok: false, reason: 'finalized' };

        if (DSA5GodsMenuConfig.hasUsedSpecialSchip(msg.flags?.data, key)) return { ok: false, reason: 'alreadyUsed' };
        const currentSpecials = msg.flags?.data?.fateSpecialUsed || [];

        await msg.update({ 'flags.data.fateSpecialUsed': [...currentSpecials, key] });

        let remaining = cfg.maxTotal;
        const applied = [];
        for (const entry of allocations) {
            if (remaining <= 0 || entry.actorId === casterId) continue;
            const amount = Math.clamp(Math.trunc(Number(entry.amount) || 0), 0, Math.min(cfg.maxPerTarget, remaining));
            if (amount <= 0) continue;

            const target = game.actors.get(entry.actorId);
            if (!target || !cfg.filterTarget(target)) continue;

            const current = Number(foundry.utils.getProperty(target, cfg.prop)) || 0;
            await target.update({ [cfg.prop]: current + amount });
            remaining -= amount;
            applied.push({ actorId: target.id, name: target.name, amount });
        }

        return { ok: true, applied };
    } finally {
        pendingRegenBlessings.delete(lockKey);
    }
}

export function applyRegenBlessing(payload) {
    return delegateToGM(REGEN_BLESSING_QUERY, executeRegenBlessingUpdates, payload);
}

async function executeXeledonRollUpdate({ casterId, messageId, postFunction, testData, cardOptions, flagUpdates, clearTargets }, { user } = {}) {
    if (!verifyCasterPermission(casterId, 'Xeledon', user)) return { ok: false, reason: 'unauthorized' };
    if (pendingXeledonUpdates.has(messageId)) return { ok: false, reason: 'alreadyUsed' };
    pendingXeledonUpdates.add(messageId);

    try {
        const msg = game.messages.get(messageId);
        if (!msg?.flags?.data?.preData) return { ok: false, reason: 'invalid' };

        if (DSA5GodsMenuConfig.hasUsedSpecialSchip(msg.flags.data, 'Xeledon')) return { ok: false, reason: 'alreadyUsed' };
        const currentSpecials = msg.flags.data.fateSpecialUsed || [];

        const targetActor = ChatMessage.getSpeakerActor(msg.speaker);
        if (!targetActor || typeof targetActor[postFunction] !== 'function') return { ok: false, reason: 'invalid' };

        if (clearTargets) DSA5_Utility.clearUserTargets();
        if (testData.roll) testData.roll = DiceDSA5.fromRollData(testData.roll);
        cardOptions.user = msg.author;

        await targetActor[postFunction]({ testData, cardOptions }, { rerenderMessage: msg });

        const updatedMsg = game.messages.get(messageId);
        if (updatedMsg) {
            await updatedMsg.update({
                ...flagUpdates,
                'flags.data.fateSpecialUsed': [...currentSpecials, 'Xeledon'],
            });
        }

        return { ok: true };
    } finally {
        pendingXeledonUpdates.delete(messageId);
    }
}

export function applyXeledonRollUpdate(payload) {
    return delegateToGM(XELEDON_ROLL_QUERY, executeXeledonRollUpdate, payload);
}

function installForcedCritPatch() {
    if (DiceDSA5?._forcedCritWrapped) return;
    if (typeof DiceDSA5?._rollSingleD20 !== 'function' || typeof DiceDSA5?.detailedWeaponResult !== 'function') return;

    DiceDSA5._forcedCritWrapped = true;

    const originalRollSingleD20 = DiceDSA5._rollSingleD20.bind(DiceDSA5);
    DiceDSA5._rollSingleD20 = async function (roll, res, id, modifier, testData, combatskill = '', multiplier = 1) {
        const orig = testData?.forcedCritOrigRoll;
        const rollTotal = roll?.total ?? roll?._total;
        if (testData?.forcedCrit && orig?.characteristics?.length && rollTotal === orig.res) {
            return {
                successLevel: 3,
                characteristics: foundry.utils.deepClone(orig.characteristics),
                description: _loc('CriticalSuccess'),
                preData: testData,
                modifiers: modifier,
                extra: { attackFromBehind: testData.extra?.attackFromBehind },
            };
        }
        return originalRollSingleD20(roll, res, id, modifier, testData, combatskill, multiplier);
    };

    const originalDetailedWeaponResult = DiceDSA5.detailedWeaponResult.bind(DiceDSA5);
    DiceDSA5.detailedWeaponResult = async function (result, testData, source) {
        if (testData?.forcedCrit && result.successLevel > 0 && result.successLevel < 3) {
            result.successLevel = 3;
            result.description = _loc('CriticalSuccess');
        }
        return originalDetailedWeaponResult(result, testData, source);
    };
}

Hooks.once('init', () => {
    CONFIG.queries[REGEN_BLESSING_QUERY] = executeRegenBlessingUpdates;
    CONFIG.queries[XELEDON_ROLL_QUERY] = executeXeledonRollUpdate;
    installForcedCritPatch();
});

Hooks.on('preUpdateActor', (actor, changes, options) => {
    const next = foundry.utils.getProperty(changes, 'system.status.fatePoints.value');
    if (next == null) return;
    if (Number(next) > Number(actor.system.status.fatePoints.value || 0)) {
        options.dsa5ClearDemonSchipRegen = true;
    }
});

Hooks.on('updateActor', async (actor, _changes, options, userId) => {
    if (userId !== game.user.id) return;
    if (!options?.dsa5ClearDemonSchipRegen) return;
    await clearDemonSchipRegen(actor);
});
