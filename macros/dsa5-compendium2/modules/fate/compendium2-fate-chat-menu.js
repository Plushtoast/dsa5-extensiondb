import { getRegenFateStatus, hasAnyUsableRegenSchip } from './compendium2-fate-context.js';

Hooks.on('dsa5.fateContextOptions', (fateOptions) => {
    const useSchip = fateOptions.find((option) => option.label === 'CHATCONTEXT.UseSchip');
    if (!useSchip) return;

    const coreVisible = useSchip.visible;
    useSchip.visible = (li) => coreVisible(li) || canUseRegenSchip(li);
});

function canUseRegenSchip(li) {
    const el = li?.[0] ?? li;
    const message = el?.dataset?.messageId ? game.messages.get(el.dataset.messageId) : null;
    if (!message?.flags?.data?.preData) return false;

    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!actor || !(actor.isOwner || game.user.isGM)) return false;

    const status = getRegenFateStatus(actor, message.flags.data);
    if (!status.isRegen || (status.heilkraftAvailable <= 0 && !status.canReroll)) return false;

    return hasAnyUsableRegenSchip(actor);
}
