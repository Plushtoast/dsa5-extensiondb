import { DSA5GodsMenuConfig } from './config.js';

const MASTER_SCHIP_SETTING = 'masterschips';
const MASTER_IMG_FULL = 'systems/dsa5/icons/meisterschip.webp';
const MASTER_IMG_EMPTY = 'systems/dsa5/icons/gray_meisterschip.webp';

async function addMasterSchip(_ev, target) {
    if (!game.user.isGM) return;

    const delta = Number(target?.dataset?.value);
    if (!Number.isFinite(delta) || delta === 0) return;

    const { current, max } = DSA5GodsMenuConfig.getSchipSetting(MASTER_SCHIP_SETTING);
    const nextMax = Math.max(0, max + delta);
    const nextCurrent = Math.min(nextMax, current);

    await DSA5GodsMenuConfig.setSchipSetting(MASTER_SCHIP_SETTING, nextCurrent, nextMax);
}

async function masterSchip(_ev, target) {
    if (!game.user.isGM) return;

    let val = Number(target?.dataset?.val);
    if (!Number.isFinite(val)) return;

    const fullCount = target.closest('.col')?.querySelectorAll('.fullSchip').length ?? 0;
    if (val === 1 && fullCount === 1) val = 0;

    const { max } = DSA5GodsMenuConfig.getSchipSetting(MASTER_SCHIP_SETTING);
    const nextCurrent = Math.clamp(val, 0, max);

    await DSA5GodsMenuConfig.setSchipSetting(MASTER_SCHIP_SETTING, nextCurrent, max);
}

Hooks.once('init', () => {
    game.settings.register('dsa5', MASTER_SCHIP_SETTING, {
        name: 'GodsMenu.masterFatePoints',
        hint: 'GodsMenu.masterFatePointsTooltip',
        scope: 'world',
        config: false,
        default: '0/0',
        type: String,
        onChange: () => {
            const menu = game.dsa5?.apps?.gameMasterMenu;
            if (game.user.isGM && menu?.rendered) menu.render();
        },
    });
});

Hooks.on('dsa5.registerMasterMenuActions', (actions) => {
    actions.addMasterSchip = addMasterSchip;
    actions.masterschip = masterSchip;
});

Hooks.on('dsa5.prepareMasterMenu', (data) => {
    if (!Array.isArray(data?.extraSchipRows)) return;

    data.extraSchipRows.push({
        label: 'GodsMenu.masterFatePoints',
        tooltip: 'GodsMenu.masterFatePointsTooltip',
        tooltipClass: 'gods-rules-tooltip',
        schips: game.dsa5.apps.RuleChaos.schipsFromSetting(MASTER_SCHIP_SETTING, {
            imgFull: MASTER_IMG_FULL,
            imgEmpty: MASTER_IMG_EMPTY,
        }),
        schipAction: 'masterschip',
        addAction: 'addMasterSchip',
        schipCssClass: 'groupschip master-schip-bg',
    });
});
