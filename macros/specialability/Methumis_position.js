const DELAY_PHASES = 5;

const dict = {
  de: {
    title: "Methumis-Stil",
    notInCombat: "Akteur befindet sich in keinem laufenden Kampf mit ausgewürfelter Initiative.",
    unsupportedCombatMode: "Diese Fähigkeit kann in diesem Kampfmodus nicht eingesetzt werden.",
    noPermission: "Keine Berechtigung, die Initiative dieses Kämpfers zu ändern.",
    noSkill: (name) => `besitzt das Talent "${name}" nicht.`,
  },
  en: {
    title: "Methumis Style",
    notInCombat: "Actor is not in an active combat with rolled initiative.",
    unsupportedCombatMode: "This ability cannot be used in this combat mode.",
    noPermission: "No permission to change this combatant's initiative.",
    noSkill: (name) => `does not have the skill "${name}".`,
  },
}[game.i18n.lang === "en" ? "en" : "de"];

if (!actor) return;

const combat = game.combat;
const combatant =
  combat?.combatant?.actor?.uuid === actor.uuid
    ? combat.combatant
    : combat?.combatants.find((c) => c.actor?.uuid === actor.uuid);

if (!combat?.started || !combatant || combatant.initiative == null) {
  return ui.notifications.warn(dict.notInCombat);
}

if (combat.isChase || combat.isNavalMkr) {
  return ui.notifications.warn(dict.unsupportedCombatMode);
}

if (!combatant.isOwner) {
  return ui.notifications.warn(dict.noPermission);
}

const skillName = _loc("LocalizedIDs.warfare");
const skill = actor.items.find((i) => i.type === "skill" && i.name === skillName);
if (!skill) {
  return ui.notifications.warn(`${actor.name} ${dict.noSkill(skillName)}`);
}

const sourceName = item?.name ?? dict.title;

const setupData = await actor.setupSkill(
  skill,
  { situationalModifiers: [{ name: sourceName, value: -2, selected: true }] },
  combatant.tokenId
);
const res = await actor.basicTest(setupData);
if (!(res?.result?.successLevel > 0)) return;

const oldIni = combatant.properInitiative;
const newIni = Math.max(0, Math.round((oldIni - DELAY_PHASES) * 1e6) / 1e6);
const isCurrentTurn = combat.combatant?.id === combatant.id;

let nextCombatant = null;
if (isCurrentTurn) {
  const skipDefeated = Boolean(combat.settings?.skipDefeated);
  const currentGroupId = combatant.group?.id ?? combatant.group ?? null;
  for (let i = combat.turn + 1; i < combat.turns.length; i++) {
    const candidate = combat.turns[i];
    if (skipDefeated && candidate.isDefeated) continue;
    const candidateGroupId = candidate.group?.id ?? candidate.group ?? null;
    if (currentGroupId && candidateGroupId === currentGroupId) continue;
    nextCombatant = candidate;
    break;
  }
}

const nextIni = nextCombatant?.properInitiative ?? -Infinity;
const willPassTurn = isCurrentTurn && nextIni > newIni;

if (willPassTurn) {
  await combat.nextTurn();
}

await combatant.update({ "system.roundInitiative": newIni });

await actor.addCondition("advantageousPosition");
