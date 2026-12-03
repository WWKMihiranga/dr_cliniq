/**
 * A safety net, not a medicine database: it catches a medicine whose name, or whose common family,
 * matches a recorded allergy. A qualified clinician should review this list before real use.
 */
const FAMILIES: [string[], string[]][] = [
  [
    ['penicillin'],
    [
      'penicillin',
      'amoxicillin',
      'amoxycillin',
      'ampicillin',
      'co-amoxiclav',
      'coamoxiclav',
      'augmentin',
      'cloxacillin',
      'flucloxacillin',
      'dicloxacillin',
      'piperacillin',
    ],
  ],
  [
    ['sulfa', 'sulpha', 'sulfonamide', 'sulphonamide'],
    ['sulfamethoxazole', 'sulphamethoxazole', 'co-trimoxazole', 'cotrimoxazole', 'bactrim', 'septrin', 'sulfasalazine', 'sulfadiazine'],
  ],
  [
    ['nsaid', 'ibuprofen', 'aspirin', 'diclofenac', 'naproxen'],
    ['ibuprofen', 'aspirin', 'diclofenac', 'naproxen', 'mefenamic', 'ketorolac', 'indomethacin', 'piroxicam', 'celecoxib', 'etoricoxib', 'ketoprofen'],
  ],
  [
    ['cephalosporin', 'cefalexin', 'cephalexin'],
    ['cefalexin', 'cephalexin', 'cefuroxime', 'ceftriaxone', 'cefixime', 'cefaclor', 'cefadroxil', 'cefpodoxime'],
  ],
  [
    ['macrolide', 'erythromycin'],
    ['erythromycin', 'azithromycin', 'clarithromycin'],
  ],
  [
    ['quinolone', 'ciprofloxacin'],
    ['ciprofloxacin', 'levofloxacin', 'ofloxacin', 'norfloxacin', 'moxifloxacin'],
  ],
  [
    ['tetracycline', 'doxycycline'],
    ['tetracycline', 'doxycycline', 'minocycline'],
  ],
  [
    ['opioid', 'codeine', 'morphine', 'tramadol'],
    ['codeine', 'tramadol', 'morphine', 'pethidine', 'oxycodone'],
  ],
  [
    ['paracetamol', 'acetaminophen'],
    ['paracetamol', 'acetaminophen', 'panadol'],
  ],
];

const clean = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .trim();

/** Each medicine that may clash, with the allergy it may clash with. */
export function allergyClashes(allergies: string[], medicines: (string | null | undefined)[]): { medicine: string; allergy: string }[] {
  const found: { medicine: string; allergy: string }[] = [];
  for (const raw of medicines) {
    if (!raw?.trim()) continue;
    const med = clean(raw);
    for (const allergy of allergies) {
      const a = clean(allergy);
      if (a.length < 3) continue;
      const family = FAMILIES.filter(([keys, members]) => keys.some((k) => a.includes(k)) || members.some((m) => a.includes(m))).flatMap(([, m]) => m);
      const direct = a.split(' ').some((word) => word.length >= 4 && med.includes(word));
      if (direct || family.some((m) => med.includes(m))) {
        found.push({ medicine: raw.trim(), allergy: allergy.trim() });
        break;
      }
    }
  }
  return found;
}

export const clashText = (list: { medicine: string; allergy: string }[]) =>
  `Possible allergy: ${list.map((c) => `${c.medicine} (allergic to ${c.allergy})`).join(', ')}.`;
