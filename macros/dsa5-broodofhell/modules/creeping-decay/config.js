export const MODULE_ID = "dsa5-broodofhell";
export const STATUS_ID = "creepingDecay";
export const SETTING_ENABLED = "enableCreepingDecay";
export const FLAG_KEY = "creepingDecay";
export const FLAG_LAST_STAGE = "lastProcessedStage";
export const MAX_STAGE = 4;

export const TEMPLATES = Object.freeze({
    card: `modules/${MODULE_ID}/templates/chat/creeping-decay-card.hbs`,
    dialog: `modules/${MODULE_ID}/templates/dialog/creeping-decay-dialog.hbs`,
    daemonRot: `modules/${MODULE_ID}/templates/chat/creeping-decay-daemon-rot.hbs`,
    adoptionString: "systems/dsa5/templates/dialog/requires-adoption-string-dialog.hbs",
    adoptionSelect: "systems/dsa5/templates/dialog/requires-adoption-dialog.hbs",
});

export const CREEPING_DECAY_STATUS = Object.freeze({
    id: STATUS_ID,
    name: "CONDITION.creepingDecay",
    img: "icons/svg/biohazard.svg",
    description: "CONDITIONDESCRIPTION.creepingDecay",
    system: {
        condition: {
            value: 1,
            max: MAX_STAGE,
        },
        changes: [{ key: `system.condition.${STATUS_ID}`, type: "add", value: 1 }],
    },
});

export const STAGE_DISADVANTAGE_KEYS = Object.freeze({
    1: [
        "slow",
        "colorBlind",
        "susceptibleToPoison",
        "brittle",
        "preyScent",
        "susceptibleToDisease",
    ],
    2: [
        "restrictedSense",
        "lightSensitive",
        "poorRegenerationLeP",
        "fragile",
    ],
    3: [
        "restrictedSense",
        "obese",
        "nightBlind",
        "poorRegenerationLeP",
        "mute",
        "maimed",
        "fragile",
    ],
    4: [
        "blind",
        "deaf",
        "maimed",
    ],
});

export const INVOCATIO_KEYS = Object.freeze([
    "invocatioMinima",
    "invocatioMinor",
    "invocatioMaior",
    "invocatioMaxima",
]);

export const ATTACK_ROLL_TYPES = new Set([
    "weapon",
    "meleeweapon",
    "rangeweapon",
    "trait",
    "weaponless",
]);
