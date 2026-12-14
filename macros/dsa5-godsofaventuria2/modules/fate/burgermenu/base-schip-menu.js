import { DSA5GodsMenuConfig } from '../config.js';
import { triggerStandaloneSpecialSchip, triggerStandaloneMasterSchip } from '../fate-actions.js';

function registerBurgerMenuHook(hookKey, createMenu) {
    Hooks.once('setup', () => {
        const hookRegistry = game.dsa5.dsa5HookRegistry;
        if (hookRegistry?.has(hookKey)) return;

        hookRegistry?.add(hookKey);
        const menu = createMenu();

        Hooks.on('dsa5.getRollDialogContextOptions', (dialogState, menuItems) => {
            if (menu.matches(dialogState)) {
                menuItems.push(...menu.getBurgerMenuItems(dialogState));
            }
        });
    });
}

async function applyAndRefresh(rule, apply, dialogState, prepared) {
    const { dialog } = dialogState;
    if (!dialog?.rendered) return;
    await apply(rule, dialogState, prepared);
    rule.getSituationalModifiersWidget(dialog)?.dispatchChange();
}

export function registerSchipBurgerMenu({
    hookKey,
    key,
    abilityNameKey,
    labelKey,
    alreadyActiveKey,
    matches,
    isApplied,
    getRollDetails,
    apply,
    beforeTrigger = null,
    onExecuted = null,
}) {
    const pendingDialogs = new WeakSet();
    const blockedDialogs = new WeakSet();

    registerBurgerMenuHook(hookKey, () => {
        class SchipBurgerMenu extends game.dsa5.api.RollDialogBurgerMenuRule {
            constructor() {
                super({ abilityNameKey });
            }

            matches(dialogState) {
                const { actor } = dialogState;
                if (!actor || !matches(dialogState)) return false;
                return DSA5GodsMenuConfig.getSpecialSchip(actor, key).current > 0;
            }

            getBurgerMenuItems(dialogState) {
                return [{
                    label: _loc(labelKey),
                    icon: `<i class="schip tiny fullSchip gods-burger-schip-icon" style="${DSA5GodsMenuConfig.chipStyle(key)}"></i>`,
                    onClick: async () => {
                        const { dialog, actor } = dialogState;
                        if (pendingDialogs.has(dialog)) return;

                        if (isApplied(this, dialogState)) {
                            ui.notifications.warn(_loc(alreadyActiveKey));
                            return;
                        }
                        if (blockedDialogs.has(dialog)) {
                            ui.notifications.warn(_loc('GodsMenu.FateTab.SpecialRollBlockedTitle'));
                            return;
                        }

                        pendingDialogs.add(dialog);
                        try {
                            const prepared = beforeTrigger ? await beforeTrigger(this, dialogState) : undefined;
                            if (prepared === null) return;

                            const result = await triggerStandaloneSpecialSchip({
                                actor,
                                key,
                                actionLabel: _loc(labelKey),
                                rollDetails: getRollDetails(dialogState, prepared),
                            });

                            if (result.blocked) {
                                blockedDialogs.add(dialog);
                                return;
                            }
                            if (!result.executed) return;

                            if (onExecuted) await onExecuted(this, dialogState, prepared);
                            await applyAndRefresh(this, apply, dialogState, prepared);
                        } finally {
                            pendingDialogs.delete(dialog);
                        }
                    },
                }];
            }
        }

        return new SchipBurgerMenu();
    });
}

export function registerMasterSchipBurgerMenu({
    hookKey,
    labelKey,
    alreadyActiveKey,
    cost = 1,
    matches,
    isApplied,
    getRollDetails,
    apply,
}) {
    const pendingDialogs = new WeakSet();

    registerBurgerMenuHook(hookKey, () => {
        class MasterSchipBurgerMenu extends game.dsa5.api.RollDialogBurgerMenuRule {
            constructor() {
                super({ abilityNameKey: labelKey });
            }

            matches(dialogState) {
                if (!game.user.isGM || !dialogState.actor || !matches(dialogState)) return false;
                return DSA5GodsMenuConfig.getSchipSetting('masterschips').current >= cost;
            }

            getBurgerMenuItems(dialogState) {
                return [{
                    label: _loc(labelKey),
                    icon: '<i class="schip tiny fullSchip master-schip-bg gods-burger-schip-icon" style="background-image: url(\'systems/dsa5/icons/meisterschip.webp\');"></i>',
                    onClick: async () => {
                        const { dialog, actor } = dialogState;
                        if (pendingDialogs.has(dialog)) return;

                        if (isApplied(this, dialogState)) {
                            ui.notifications.warn(_loc(alreadyActiveKey));
                            return;
                        }

                        pendingDialogs.add(dialog);
                        try {
                            const result = await triggerStandaloneMasterSchip({
                                actor,
                                actionLabel: _loc(labelKey),
                                rollDetails: getRollDetails(dialogState),
                                amount: cost,
                            });
                            if (!result.executed) return;

                            await applyAndRefresh(this, apply, dialogState);
                        } finally {
                            pendingDialogs.delete(dialog);
                        }
                    },
                }];
            }
        }

        return new MasterSchipBurgerMenu();
    });
}
