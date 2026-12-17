import {
    ATTACK_ROLL_TYPES,
    INVOCATIO_KEYS,
    MAX_STAGE,
    MODULE_ID,
    SETTING_ENABLED,
    STAGE_DISADVANTAGE_KEYS,
    STATUS_ID,
    TEMPLATES,
} from "./config.js";

const { renderTemplate } = foundry.applications.handlebars;
const { DialogV2 } = foundry.applications.api;

export function normalize(value) {
    return String(value ?? "").trim().toLocaleLowerCase();
}

export function toRoman(stage) {
    return ["", "I", "II", "III", "IV", "V", "VI"][stage] ?? String(stage);
}

export function isActiveGM() {
    return game.dsa5?.apps?.DSA5_Utility?.isActiveGM?.() ?? game.user.isGM;
}

export function isCreepingDecayEnabled() {
    return Boolean(game.settings.get(MODULE_ID, SETTING_ENABLED));
}

export function canAutomateCreepingDecay() {
    return isActiveGM() && isCreepingDecayEnabled();
}

export function locDisadvantage(key) {
    return _loc(`BROODOFHELL.creepingDecay.disadvantages.${key}`);
}

export function isDemon(actor) {
    const creatureClass = normalize(actor?.system?.creatureClass?.value);
    const demonTerm = normalize(_loc("CONJURATION.demon"));
    return Boolean(creatureClass && demonTerm && creatureClass.includes(demonTerm));
}

export function getCreepingDecayLevel(actor) {
    if (!actor) return 0;
    const effect = actor.effects.find((e) => !e.disabled && e.statuses?.has(STATUS_ID));
    return Number(effect?.system?.condition?.value ?? actor.system?.condition?.[STATUS_ID] ?? 0) || 0;
}

export function isDemonicSpellOrInvocatio(source) {
    if (!source || !["spell", "ritual"].includes(source.type)) return false;

    const demonicTerm = normalize(_loc("BROODOFHELL.creepingDecay.demonicFeature"));
    const features = String(source.system?.feature ?? "")
        .split(/[,;]+/)
        .map(normalize)
        .filter(Boolean);

    if (
        demonicTerm &&
        features.some((f) => f === demonicTerm || f.startsWith(`${demonicTerm} (`))
    ) {
        return true;
    }

    const spellName = normalize(source.name);
    return INVOCATIO_KEYS.some((key) => {
        const invocatioName = normalize(_loc(`BROODOFHELL.creepingDecay.invocatioSpells.${key}`));
        return invocatioName && spellName.includes(invocatioName);
    });
}

export function isCriticalAttack(preData, postData) {
    if (!postData || Number(postData.successLevel) < 3) return false;
    return (
        preData?.mode === "attack" ||
        postData.options?.mode === "attack" ||
        ATTACK_ROLL_TYPES.has(postData.rollType)
    );
}

function getAdvantageRules() {
    return (
        game.dsa5?.apps?.AdvantageRulesDSA5 ??
        game.dsa5?.apps?.ItemRulesDSA5?.children?.AdvantageRulesDSA5 ??
        null
    );
}

function findActorItem(actor, name, type) {
    if (!actor) return null;
    const target = normalize(name);
    return actor.items.find((i) => i.type === type && normalize(i.name) === target) ?? null;
}

function getItemStep(item) {
    return Number(item?.system?.step?.value) || 1;
}

function formatRankedName(name, step) {
    return `${name} ${toRoman(step)}`;
}

function isAtMaxRank(actor, itemName, type) {
    const existing = findActorItem(actor, itemName, type);
    if (!existing) return false;
    const maxStep = Number(existing.system?.max?.value) || 0;
    return maxStep <= 0 || getItemStep(existing) >= maxStep;
}

function filterSelectableVariants(variants, actor) {
    return actor ? variants.filter((v) => !isAtMaxRank(actor, v.name, "disadvantage")) : variants;
}

async function resolveCompendiumCandidates(names, type) {
    const rawNames = (Array.isArray(names) ? names : [names]).filter(Boolean);
    const resolved = { exact: null, placeholder: null, variants: [] };
    const seenVariants = new Map();

    const inspectEntry = (entry, load) => {
        if (entry.type !== type) return;
        const entryName = entry.name?.trim() ?? "";
        const normEntry = normalize(entryName);

        for (const rawName of rawNames) {
            const normTarget = normalize(rawName);
            const normPlaceholder = `${normTarget} ()`;

            if (!resolved.exact && normEntry === normTarget) {
                resolved.exact = { name: entryName, load };
                return;
            }

            if (!resolved.placeholder && normEntry === normPlaceholder) {
                resolved.placeholder = { name: entryName, load };
                return;
            }

            if (
                normEntry.startsWith(`${normTarget} (`) &&
                normEntry.endsWith(")") &&
                normEntry !== normPlaceholder &&
                !seenVariants.has(normEntry)
            ) {
                seenVariants.set(normEntry, { name: entryName, load });
            }
        }
    };

    for (const pack of game.packs) {
        if (pack.documentName !== "Item") continue;
        const packLang = pack.metadata?.flags?.dsalang;
        if (packLang && packLang !== game.i18n.lang) continue;

        const index = pack.index.size ? pack.index : await pack.getIndex();
        for (const entry of index) {
            inspectEntry(entry, () => pack.getDocument(entry._id));
        }
    }

    for (const doc of game.items) {
        inspectEntry(doc, async () => doc);
    }

    resolved.variants = Array.from(seenVariants.values()).sort((a, b) =>
        a.name.localeCompare(b.name, game.i18n.lang)
    );
    return resolved;
}

export async function findCompendiumItem(names, type) {
    const resolved = await resolveCompendiumCandidates(names, type);
    const candidate = resolved.exact ?? resolved.placeholder;
    return candidate ? candidate.load() : null;
}

function formatHtmlBlock(rawText) {
    const trimmed = String(rawText ?? "").trim();
    if (!trimmed) return "";
    return trimmed.startsWith("<") ? trimmed : `<p>${foundry.utils.escapeHTML(trimmed)}</p>`;
}

async function buildDisadvantageTooltipHtml(displayName, itemDoc) {
    const description = formatHtmlBlock(itemDoc.system?.description?.value);
    const rule = formatHtmlBlock(itemDoc.system?.rule?.value);

    const parts = [];
    if (description) parts.push(description);
    if (rule && !description.includes(rule)) parts.push(rule);

    const rawBody = parts.join("");
    const enrichedBody = rawBody
        ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(rawBody, {
            secrets: game.user.isGM,
        })
        : "";

    return `<div class="itemTooltip"><h1>${foundry.utils.escapeHTML(displayName)}</h1>${enrichedBody}</div>`;
}

export async function resolveStageDisadvantages(stage, actor = null) {
    const keys = STAGE_DISADVANTAGE_KEYS[stage] ?? [];
    if (!keys.length) return [];

    const results = await Promise.all(
        keys.map(async (key) => {
            const label = locDisadvantage(key);
            const resolved = await resolveCompendiumCandidates(label, "disadvantage");

            let candidate = null;
            if (resolved.exact) {
                if (actor && isAtMaxRank(actor, resolved.exact.name, "disadvantage")) return null;
                candidate = resolved.exact;
            } else if (resolved.variants.length) {
                candidate = filterSelectableVariants(resolved.variants, actor)[0] ?? null;
            } else if (resolved.placeholder) {
                candidate = resolved.placeholder;
            }

            if (!candidate) return null;

            const itemDoc = await candidate.load();
            if (!itemDoc) return null;

            return {
                key,
                label,
                tooltipHtml: await buildDisadvantageTooltipHtml(label, itemDoc),
            };
        })
    );

    return results.filter(Boolean);
}

async function promptAdoptionDialog(template, context, { useSelect2 = false } = {}) {
    const content = await renderTemplate(template, context);

    return DialogV2.wait({
        window: { title: "DIALOG.ItemRequiresAdoption" },
        content,
        rejectClose: false,
        ...(useSelect2 && {
            render: (_ev, dialog) => {
                $(dialog.element).find(".select2").each(function () {
                    const $el = $(this);
                    if (!$el.data("select2")) $el.select2({ width: "100%" });
                });
            },
        }),
        buttons: [
            {
                action: "yes",
                icon: "fa fa-check",
                label: "yes",
                default: true,
                callback: (_ev, button) => {
                    const value = button.form?.elements?.entryselection?.value;
                    return (useSelect2 ? value : value?.trim()) || null;
                },
            },
            {
                action: "no",
                icon: "fas fa-times",
                label: "cancel",
                callback: () => null,
            },
        ],
    });
}

async function promptSelectFromList(items, original) {
    const selectedName = await promptAdoptionDialog(
        TEMPLATES.adoptionSelect,
        { items, original },
        { useSelect2: true }
    );
    return selectedName ? items.find((i) => i.name === selectedName) ?? null : null;
}

async function promptItemAdoption(actor, itemData) {
    const adoptionConfig = game.dsa5?.config?.vantagesNeedingAdaption?.[itemData.name];

    if (adoptionConfig && adoptionConfig.items !== "text") {
        const items = actor.items
            .filter((i) => adoptionConfig.items.includes(i.type))
            .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
        return promptSelectFromList(items, itemData);
    }

    const entered = await promptAdoptionDialog(TEMPLATES.adoptionString, { original: itemData });
    return entered ? { name: entered } : null;
}

export async function applyDisadvantage(actor, itemDoc) {
    const itemData = itemDoc.toObject();
    delete itemData._id;

    const needsAdoption =
        Boolean(game.dsa5?.config?.vantagesNeedingAdaption?.[itemData.name]) ||
        /\(\)\s*$/.test(itemData.name);

    let adoptedItem = null;
    let resolvedName = itemData.name;

    if (needsAdoption) {
        adoptedItem = await promptItemAdoption(actor, itemData);
        if (!adoptedItem) return { applied: false, cancelled: true };
        resolvedName = `${itemData.name.replace(" ()", "")} (${adoptedItem.name})`;
    }

    if (isAtMaxRank(actor, resolvedName, itemData.type)) {
        ui.notifications.warn(
            _loc("BROODOFHELL.creepingDecay.alreadyAtMaxRank", { name: resolvedName })
        );
        return { applied: false, reason: "maxRank" };
    }

    const AdvantageRules = getAdvantageRules();
    if (!AdvantageRules) {
        itemData.name = resolvedName;
        await actor.createEmbeddedDocuments("Item", [itemData]);
        return { applied: true, itemName: resolvedName };
    }

    await AdvantageRules._vantageReturnFunction(actor, itemData, itemData.type, adoptedItem);

    const updatedItem = findActorItem(actor, resolvedName, itemData.type);
    const maxStep = Number(updatedItem?.system?.max?.value) || 1;
    const displayName =
        maxStep > 1 ? formatRankedName(resolvedName, getItemStep(updatedItem)) : resolvedName;

    return { applied: true, itemName: displayName };
}

export async function applyDisadvantageByName(actor, disadvantageName) {
    const resolved = await resolveCompendiumCandidates(disadvantageName, "disadvantage");

    if (resolved.exact) {
        return applyDisadvantage(actor, await resolved.exact.load());
    }

    if (resolved.variants.length) {
        const selectable = filterSelectableVariants(resolved.variants, actor);
        if (!selectable.length) {
            ui.notifications.warn(
                _loc("BROODOFHELL.creepingDecay.alreadyAtMaxRank", { name: disadvantageName })
            );
            return { applied: false, reason: "maxRank" };
        }

        const chosen = await promptSelectFromList(selectable, { name: disadvantageName });
        if (!chosen) return { applied: false, cancelled: true };

        return applyDisadvantage(actor, await chosen.load());
    }

    if (resolved.placeholder) {
        return applyDisadvantage(actor, await resolved.placeholder.load());
    }

    ui.notifications.warn(
        _loc("BROODOFHELL.creepingDecay.itemNotFound", { name: disadvantageName })
    );
    return { applied: false, reason: "notFound" };
}

export async function degradeAppearance(actor) {
    const AdvantageRules = getAdvantageRules();
    const APTracker = game.dsa5?.apps?.APTracker;
    const goodName = _loc("BROODOFHELL.creepingDecay.appearance.goodLooks");
    const uglyName = _loc("BROODOFHELL.creepingDecay.appearance.ugly");
    const normalLabel = _loc("BROODOFHELL.creepingDecay.appearance.normal");
    const formatChange = (from, to) =>
        _loc("BROODOFHELL.creepingDecay.appearance.changed", { from, to });

    const goodLooks = findActorItem(actor, goodName, "advantage");
    if (goodLooks) {
        const currentStep = getItemStep(goodLooks);
        if (currentStep > 1) {
            const nextStep = currentStep - 1;
            const refund = AdvantageRules ? -AdvantageRules.stepXPCost(goodLooks.system, nextStep) : 0;

            await goodLooks.update({ "system.step.value": nextStep });
            await AdvantageRules?.vantageStepsChanged(actor, goodLooks, -1);

            if (Number.isFinite(refund) && refund !== 0) {
                await actor._updateAPs(refund, {}, { render: false });
                await APTracker?.track?.(
                    actor,
                    { type: "item", item: goodLooks, previous: currentStep, next: nextStep },
                    refund
                );
            }

            return formatChange(
                formatRankedName(goodLooks.name, currentStep),
                formatRankedName(goodLooks.name, nextStep)
            );
        }

        await AdvantageRules?.vantageRemoved(actor, goodLooks, false);
        await actor.deleteEmbeddedDocuments("Item", [goodLooks.id]);

        return formatChange(formatRankedName(goodLooks.name, 1), normalLabel);
    }

    const ugly = findActorItem(actor, uglyName, "disadvantage");
    if (ugly) {
        const currentStep = getItemStep(ugly);
        const maxStep = Number(ugly.system?.max?.value) || 2;
        if (currentStep >= maxStep) {
            return _loc("BROODOFHELL.creepingDecay.appearance.alreadyMin", {
                name: formatRankedName(ugly.name, currentStep),
            });
        }

        const result = await applyDisadvantage(actor, ugly);
        if (!result.applied) return null;

        return formatChange(
            formatRankedName(ugly.name, currentStep),
            formatRankedName(ugly.name, currentStep + 1)
        );
    }

    const uglyCompendium = await findCompendiumItem(uglyName, "disadvantage");
    if (!uglyCompendium) {
        ui.notifications.warn(_loc("BROODOFHELL.creepingDecay.itemNotFound", { name: uglyName }));
        return _loc("BROODOFHELL.creepingDecay.appearance.notFound", { name: uglyName });
    }

    const result = await applyDisadvantage(actor, uglyCompendium);
    if (!result.applied) return null;

    return formatChange(normalLabel, formatRankedName(uglyCompendium.name, 1));
}

export async function applyDaemonRot(actor) {
    const diseaseNames = _loc("BROODOFHELL.creepingDecay.diseases.daemonRot")
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);

    const diseaseDoc = await findCompendiumItem(diseaseNames, "disease");
    if (!diseaseDoc) {
        const fallbackName = diseaseNames[0] ?? "";
        ui.notifications.warn(_loc("BROODOFHELL.creepingDecay.itemNotFound", { name: fallbackName }));
        return { missing: true, diseaseName: fallbackName };
    }

    if (!findActorItem(actor, diseaseDoc.name, "disease")) {
        const data = diseaseDoc.toObject();
        delete data._id;
        await actor.createEmbeddedDocuments("Item", [data]);
    }

    return { missing: false, diseaseName: diseaseDoc.name };
}

export async function requestWillpowerCheck(actor, { reason = "" } = {}) {
    if (!canAutomateCreepingDecay() || !actor || isDemon(actor)) return;

    const atMaxStage = getCreepingDecayLevel(actor) >= MAX_STAGE;
    const penalty = atMaxStage ? 7 : (await new Roll("1d6").evaluate()).total;

    const label = _loc("CONDITION.creepingDecay");
    const subtitle = reason ? ` (${label}: ${reason})` : ` (${label})`;
    const modifierName = _loc(
        atMaxStage
            ? "BROODOFHELL.creepingDecay.modifierMaxStage"
            : "BROODOFHELL.creepingDecay.modifierRoll",
        { label }
    );

    await game.dsa5.queries.RollRequestService.createRequest({
        category: "skill",
        name: _loc("LocalizedIDs.willpower"),
        actors: [actor],
        situationalModifiers: [
            {
                name: modifierName,
                value: -penalty,
                selected: true,
            },
        ],
        subtitle,
        opposable: false,
        label,
        flowContext: {
            type: STATUS_ID,
            atMaxStage,
            reason,
            penalty,
        },
    });
}
