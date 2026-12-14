import { registerSchipBurgerMenu } from './base-schip-menu.js';
import { prepareDemonConditionRemovals, formatDemonConditionRemovalsHtml, applyDemonConditionRemovals } from '../fate-effects.js';

const EXCLUDED_TYPES = new Set([
    'liturgy',
    'ceremony',
    'blessing',
    'regenerate',
    'poison',
    'disease',
    'fallingDamage',
]);

registerSchipBurgerMenu({
    hookKey: 'dsa5-gods.blakharaz-schip',
    key: 'Blakharaz',
    abilityNameKey: 'GodsMenu.ArchdemonSchip.Blakharaz.Name',
    labelKey: 'GodsMenu.BlakharazSchipName',
    alreadyActiveKey: 'GodsMenu.BlakharazSchipAlreadyActive',
    matches: ({ testData }) => !!testData && !EXCLUDED_TYPES.has(testData.source?.type),
    isApplied: (rule, { dialog }) => rule.hasModifierApplied(dialog, _loc('GodsMenu.BlakharazSchipNameBonus')),
    beforeTrigger: async (_rule, { actor }) => {
        const prepared = await prepareDemonConditionRemovals(actor, 'Blakharaz');
        if (!prepared) return null;

        const fearedEffect = actor.hasCondition('feared');
        return {
            ...prepared,
            fearedName: fearedEffect?.name || null,
        };
    },
    getRollDetails: ({ actor }, prepared) => {
        const removedHtml = formatDemonConditionRemovalsHtml(actor, prepared?.conditionsToRemove, prepared?.manualReductions);
        return `<p>${_loc('GodsMenu.BlakharazSchipNameBonus')}</p>${removedHtml}`;
    },
    onExecuted: async (_rule, { actor }, prepared) => {
        if (!prepared) return;
        await applyDemonConditionRemovals(actor, prepared.conditionsToRemove, prepared.manualReductions);
    },
    apply: (rule, { dialog }, prepared) => {
        if (prepared?.fearedName) {
            const fearLabels = new Set([prepared.fearedName, _loc('CONDITION.feared')]);
            rule.getSituationalModifiersWidget(dialog)?.removeModifier?.(
                (mod) => fearLabels.has(mod.name) || fearLabels.has(mod.source),
            );
        }

        rule.upsertModifier(dialog, {
            name: _loc('GodsMenu.BlakharazSchipNameBonus'),
            value: 4,
            selected: true,
            source: _loc('GodsMenu.BlakharazSchipSource'),
        });
    },
});
