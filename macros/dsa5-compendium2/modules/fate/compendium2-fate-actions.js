import { DiceDSA5, FateRolls } from './dsa5-api.js';

const STAT_MAP = {
    LeP: { label: 'wounds', color: 'mu' },
    AsP: { label: 'astralenergy', color: 'ge' },
    KaP: { label: 'karmaenergy', color: 'in' },
};

function updateCardStat(fragment, catString, newVal) {
    const input = fragment.querySelector(`input.roll-edit[data-tooltip="${CSS.escape(catString)}"]`);
    if (input) {
        input.value = String(newVal);
        input.setAttribute('value', String(newVal));
    }

    fragment.querySelectorAll('.card-content').forEach((el) => {
        if (el.innerHTML.includes(`<b>${catString}</b>:`)) {
            el.innerHTML = `\n        <b>${catString}</b>: ${newVal}\n    `;
        }
    });
}

export async function executeAddRegen(app, data, isCheat) {
    const count = app.selectedForHeilkraft.size;
    if (!count) return null;

    const sfNameLoc = _loc('LocalizedIDs.healingPower');
    let healRoll = await new Roll(`${count}d6`).evaluate();
    healRoll = await DiceDSA5.manualRolls(healRoll, sfNameLoc, { cheat: isCheat });
    await DiceDSA5._addRollDiceSoNice(data, healRoll, game.dsa5.apps.DiceSoNiceCustomization.getAttributeConfiguration('mu'));

    const results = healRoll.terms[0].results;
    const newLeP = (Number(data.postData.LeP) || 0) + healRoll.total;

    const tpl = document.createElement('template');
    tpl.innerHTML = app.message.content;

    const extraDiceHtml = results
        .map((r) => `\n    <span data-tooltip="${foundry.utils.escapeHTML(sfNameLoc)}" class="display-toggle fail die-LeP d6">${r.result}</span>`)
        .join('');

    const lepDice = tpl.content.querySelectorAll('.roll-result .die-LeP');
    const allD6 = tpl.content.querySelectorAll('.roll-result span.d6');
    const anchor = lepDice[lepDice.length - 1] || allD6[allD6.length - 1];
    if (anchor) {
        anchor.insertAdjacentHTML('afterend', extraDiceHtml);
    } else {
        tpl.content.querySelector('.roll-result')?.insertAdjacentHTML('beforeend', extraDiceHtml);
    }

    updateCardStat(tpl.content, _loc('wounds'), newLeP);

    const diceIcons = results
        .map((r) => `<span class="fail die-LeP d6">${r.result}</span>`)
        .join(' ');

    return {
        chatType: 'addRegen',
        chatActionLabel: _loc('CHATFATE.tabAddRegen'),
        chatRollDetails: `<div class="card-content roll-result center flexrow flexAlignCenter">${diceIcons}</div><p class="center"><b>+${healRoll.total} LeP</b></p>`,
        updates: {
            content: tpl.innerHTML,
            'flags.data.fatePointHeilkraftUsedCount': (data.fatePointHeilkraftUsedCount || 0) + count,
            'flags.data.postData.LeP': newLeP,
        },
        cost: count,
    };
}

export async function executeRerollRegen(app, data, isCheat) {
    const count = app.selectedForRegenReroll.size;
    if (!count) return null;

    const selectedIndices = Array.from(app.selectedForRegenReroll).sort((a, b) => a - b);
    let reroll = await new Roll(`${count}d6`).evaluate();
    reroll = await DiceDSA5.manualRolls(reroll, _loc('CHATCONTEXT.Reroll'), { cheat: isCheat });

    const diffs = { LeP: 0, AsP: 0, KaP: 0 };
    const damageChangesHtml = [];
    let colorAttr = 'mu';

    const tpl = document.createElement('template');
    tpl.innerHTML = app.message.content;
    const spans = tpl.content.querySelectorAll('.roll-result span.d6');

    for (let i = 0; i < count; i++) {
        const span = spans[selectedIndices[i]];
        if (!span) continue;

        const oldVal = parseInt(span.textContent, 10) || 0;
        const newVal = reroll.terms[0].results[i].result;
        const attr = (span.getAttribute('class') || '').match(/die-(LeP|AsP|KaP)/)?.[1] || 'LeP';

        colorAttr = STAT_MAP[attr].color;
        const finalValue = Math.max(newVal, oldVal);
        damageChangesHtml.push(FateRolls.formatDieChange(oldVal, finalValue, { char: attr, faces: 6 }).html);

        diffs[attr] += finalValue - oldVal;
        span.textContent = String(finalValue);
    }

    if (!damageChangesHtml.length) return null;

    const updates = { 'flags.data.fatePointRegenRerollUsed': true };
    for (const [stat, diff] of Object.entries(diffs)) {
        if (!diff) continue;
        const newVal = Math.max(0, (Number(data.postData[stat]) || 0) + diff);
        updates[`flags.data.postData.${stat}`] = newVal;
        updateCardStat(tpl.content, _loc(STAT_MAP[stat].label), newVal);
    }
    updates.content = tpl.innerHTML;

    await DiceDSA5._addRollDiceSoNice(data, reroll, game.dsa5.apps.DiceSoNiceCustomization.getAttributeConfiguration(colorAttr));

    return {
        chatType: 'rerollRegen',
        chatActionLabel: _loc('CHATFATE.tabRerollRegen'),
        chatRollDetails: FateRolls.formatDieChangesHtml(damageChangesHtml),
        updates,
        cost: count,
    };
}
