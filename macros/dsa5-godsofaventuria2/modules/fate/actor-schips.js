import { DSA5GodsMenuConfig } from './config.js';

Hooks.on('dsa5.prepareActorSchips', (actor, extraSchips) => {
    const specialPoints = foundry.utils.getProperty(actor, 'flags.dsa5.specialPoints');
    if (!specialPoints) return;

    for (const [key, sData] of Object.entries(specialPoints)) {
        const total = Number(sData?.value) || 0;
        if (total <= 0) continue;

        const path = `flags.dsa5.specialPoints.${key}.current`;
        const tooltip = DSA5GodsMenuConfig.schipDescriptionKey(key);
        const style = DSA5GodsMenuConfig.chipStyle(key);

        extraSchips.push(...DSA5GodsMenuConfig.buildSchipDots(total, Number(sData?.current) || 0, (_isFull, _i, css) => ({
            path,
            tooltip,
            tooltipClass: 'gods-rules-tooltip',
            cssClass: `${css} gods-schip custom-special-schips`,
            style,
        })));
    }
});
