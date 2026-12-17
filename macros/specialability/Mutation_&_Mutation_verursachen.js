const api = game.modules.get("dsa5-broodofhell")?.api;
if (!api) return;

const attacker = source?.parent;
const targets =
    actor && actor.uuid !== attacker?.uuid
        ? [actor]
        : [...game.user.targets].map((t) => t.actor).filter((a) => a && a.uuid !== attacker?.uuid);

const reason = _loc("BROODOFHELL.creepingDecay.reasonMutationAttack", {
    attacker: attacker?.name ?? "",
});

for (const target of targets) {
    await api.triggerCreepingDecayCheck(target, { reason });
}
