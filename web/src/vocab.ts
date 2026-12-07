/** Labels for the fixed vocabularies the server stores. Wording describes observations, never conditions. */

export const SYMPTOMS = [
  ["cramps", "Cramps"],
  ["pelvic_pain", "Pelvic pain"],
  ["headache", "Headache"],
  ["backache", "Backache"],
  ["breast_tenderness", "Breast tenderness"],
  ["bloating", "Bloating"],
  ["nausea", "Nausea"],
  ["fatigue", "Tiredness"],
  ["dizziness", "Dizziness"],
  ["acne", "Acne"],
  ["food_cravings", "Food cravings"],
  ["poor_sleep", "Poor sleep"],
  ["diarrhea", "Diarrhoea"],
  ["constipation", "Constipation"],
] as const;

export const MOODS = [
  ["calm", "Calm"],
  ["happy", "Happy"],
  ["energetic", "Energetic"],
  ["sensitive", "Sensitive"],
  ["irritable", "Irritable"],
  ["anxious", "Anxious"],
  ["sad", "Sad"],
  ["low_energy", "Low energy"],
] as const;

/** Cervical fluid (also called cervical mucus), described by how it looks and feels. */
export const CERVICAL_FLUID = [
  ["none_dry", "Dry or none", "Nothing noticed"],
  ["sticky", "Sticky", "Crumbly or tacky, does not stretch much"],
  ["creamy", "Creamy", "Smooth like lotion, white or cloudy"],
  ["watery", "Watery", "Thin, clear and wet"],
  ["egg_white", "Egg-white", "Clear, slippery and stretchy"],
] as const;

export const OVULATION_TEST = [
  ["negative", "Negative"],
  ["faint", "Faint line"],
  ["positive", "Positive"],
] as const;

export const PREGNANCY_TEST = [
  ["negative", "Negative"],
  ["positive", "Positive"],
  ["invalid", "Invalid"],
] as const;

export const INTIMACY = [
  ["protected", "Protected"],
  ["unprotected", "Unprotected"],
  ["not_specified", "Not specified"],
] as const;

export const FLOWS = [
  ["none", "None"],
  ["spotting", "Spotting"],
  ["light", "Light"],
  ["medium", "Medium"],
  ["heavy", "Heavy"],
] as const;

export const TRACKING = [
  ["symptoms", "Symptoms and pain"],
  ["mood", "Mood"],
  ["cervicalFluid", "Cervical fluid"],
  ["bbt", "Basal body temperature"],
  ["tests", "Ovulation and pregnancy tests"],
  ["medication", "Medication"],
  ["intimacy", "Intimacy (private)"],
  ["weight", "Weight"],
] as const;

export const labelOf = (list: readonly (readonly [string, string, ...string[]])[], value: string) =>
  list.find((x) => x[0] === value)?.[1] ?? value;
