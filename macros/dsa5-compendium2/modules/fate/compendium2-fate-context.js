const abilityStep = (actor, key) => Number(
    actor?.items?.find((i) => i.type === 'specialability' && i.name === _loc(key))?.system?.step?.value,
) || 0;

function getGroupSchipCurrent() {
    try {
        const current = Number((game.settings.get('dsa5', 'groupschips') || '0/0').split('/')[0]);
        return Number.isFinite(current) ? Math.max(0, current) : 0;
    } catch {
        return 0;
    }
}

export function isGroupMember(actor) {
    if (!actor) return false;
    const partyUuid = game.settings.get('dsa5', 'primaryParty');
    const group = (partyUuid ? fromUuidSync(partyUuid) : null) || game.actors.find((a) => a.type === 'group');
    return Object.values(group?.system?.members ?? {}).some((m) => m.uuid === actor.uuid);
}

export function getPoolAvailableFate(actor, pool, specialKey = null) {
    if (!actor) return 0;
    if (pool === 'personal') return Math.max(0, Number(actor.system?.status?.fatePoints?.value) || 0);
    if (pool === 'group') return isGroupMember(actor) ? getGroupSchipCurrent() : 0;
    if (pool === 'special') {
        if (!game.modules.get('dsa5-godsofaventuria2')?.active) return 0;
        const specialPoints = foundry.utils.getProperty(actor, 'flags.dsa5.specialPoints') || {};
        if (specialKey) return Math.max(0, Number(specialPoints[specialKey]?.current) || 0);
        return Math.max(0, ...Object.values(specialPoints).map((p) => Number(p?.current) || 0));
    }
    return 0;
}

export function hasAnyUsableRegenSchip(actor) {
    if (getPoolAvailableFate(actor, 'personal') > 0) return true;
    if (getPoolAvailableFate(actor, 'group') > 0) return true;
    return getPoolAvailableFate(actor, 'special') > 0;
}

export function getRegenFateStatus(actor, data) {
    const isRegen = (data?.postData?.rollType || data?.preData?.source?.type) === 'regenerate';
    if (!isRegen || !actor) return { isRegen: false };

    const heilkraftAvailable = Math.max(0, abilityStep(actor, 'LocalizedIDs.healingPower') - (data.fatePointHeilkraftUsedCount || 0));
    const hasRestfulRecovery = abilityStep(actor, 'LocalizedIDs.restfulRecovery') > 0;

    return {
        isRegen: true,
        heilkraftAvailable,
        hasRestfulRecovery,
        canReroll: hasRestfulRecovery && !data.fatePointRegenRerollUsed,
    };
}

export function buildCompendium2FateContext(app, context) {
    const status = getRegenFateStatus(app.dsaActor, app.message.flags.data);
    if (!status.isRegen) return context;

    if (app.selectedPool === 'master') {
        delete context.tabs.meisterschicksal;
        if (!Object.keys(context.tabs).length) {
            context.tabs.masterPlaceholder = {
                id: 'masterPlaceholder',
                group: 'sheet',
                label: 'GodsMenu.FateTab.MasterNoOption',
                cssClass: 'active',
            };
        }
        if (!context.tabs[app.tabGroups.sheet]) {
            app.tabGroups.sheet = Object.keys(context.tabs)[0];
            if (context.tabs[app.tabGroups.sheet]) context.tabs[app.tabGroups.sheet].cssClass = 'active';
        }
        context.activeTab = app.tabGroups.sheet;
        context.hasFateAction = Object.keys(context.tabs).some((id) => id !== 'noOption' && id !== 'masterPlaceholder');
        return context;
    }

    delete context.tabs.reroll;

    const sfNameLoc = _loc('LocalizedIDs.healingPower');
    const poolAvailableFate = getPoolAvailableFate(app.dsaActor, app.selectedPool, app.selectedSpecialKey);

    const regenDice = [];
    if (status.hasRestfulRecovery) {
        const tpl = document.createElement('template');
        tpl.innerHTML = app.message.content || '';
        tpl.content.querySelectorAll('.roll-result span.d6').forEach((el, index) => {
            const rawClass = el.getAttribute('class') || '';
            const attr = rawClass.match(/die-(LeP|AsP|KaP)/)?.[1] || 'd6';

            regenDice.push({
                index,
                currentValue: parseInt(el.textContent, 10) || 0,
                tooltip: el.getAttribute('data-tooltip') || '',
                cssClass: rawClass.replace(/display-toggle|d6|die-(LeP|AsP|KaP)/g, '').trim(),
                attr,
                die: 'd6',
                selected: app.selectedForRegenReroll.has(index),
            });
        });

        for (const idx of Array.from(app.selectedForRegenReroll)) {
            if (idx >= regenDice.length) app.selectedForRegenReroll.delete(idx);
        }

        if (regenDice.length && status.canReroll) {
            context.tabs.rerollRegen = {
                id: 'rerollRegen',
                group: 'sheet',
                label: 'CHATFATE.tabRerollRegen',
                cssClass: app.tabGroups.sheet === 'rerollRegen' ? 'active' : '',
            };
        }
    }

    const maxHeilkraft = Math.min(status.heilkraftAvailable, poolAvailableFate);
    for (const idx of Array.from(app.selectedForHeilkraft)) {
        if (idx >= maxHeilkraft) app.selectedForHeilkraft.delete(idx);
    }

    if (maxHeilkraft > 0) {
        context.tabs.addRegen = {
            id: 'addRegen',
            group: 'sheet',
            label: 'CHATFATE.tabAddRegen',
            cssClass: app.tabGroups.sheet === 'addRegen' ? 'active' : '',
        };
    }

    if (context.tabs.rerollRegen || context.tabs.addRegen) {
        delete context.tabs.noOption;
    }

    if (!context.tabs[app.tabGroups.sheet]) {
        app.tabGroups.sheet = Object.keys(context.tabs)[0];
        if (context.tabs[app.tabGroups.sheet]) context.tabs[app.tabGroups.sheet].cssClass = 'active';
    }

    context.heilkraftDice = Array.from({ length: maxHeilkraft }, (_, index) => ({
        index,
        selected: app.selectedForHeilkraft.has(index),
        tooltip: sfNameLoc,
        attr: 'LeP',
        die: 'd6',
        cssClass: 'fail',
    }));
    context.regenDice = regenDice;
    context.addRegenDesc = _loc('CHATFATE.AddRegenDesc');
    context.activeTab = app.tabGroups.sheet;
    context.hasFateAction = Object.keys(context.tabs).some((id) => id !== 'noOption' && id !== 'masterPlaceholder');

    return context;
}
