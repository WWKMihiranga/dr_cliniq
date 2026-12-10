/**
 * A safety net, not a medicine database: it catches a medicine whose name, brand or family matches a
 * recorded allergy, and warns more softly about a related family that sometimes reacts the same way.
 * It never blocks: the doctor ticks that they checked, and that is recorded.
 *
 * DRAFT: a qualified clinician must review these lists before real use (see docs/TECHNICAL.md).
 */
type Family = { id: string; keys: string[]; members: string[] };

const FAMILIES: Family[] = [
  {
    id: 'penicillin',
    keys: ['penicillin'],
    members: [
      'penicillin',
      'benzylpenicillin',
      'phenoxymethylpenicillin',
      'benzathine',
      'amoxicillin',
      'amoxycillin',
      'amoxil',
      'ampicillin',
      'penbritin',
      'co-amoxiclav',
      'coamoxiclav',
      'augmentin',
      'clavam',
      'cloxacillin',
      'orbenin',
      'flucloxacillin',
      'floxapen',
      'dicloxacillin',
      'piperacillin',
      'tazocin',
    ],
  },
  {
    id: 'cephalosporin',
    keys: ['cephalosporin'],
    members: [
      'cefalexin',
      'cephalexin',
      'keflex',
      'cefuroxime',
      'zinnat',
      'zinacef',
      'ceftriaxone',
      'rocephin',
      'cefixime',
      'suprax',
      'cefaclor',
      'distaclor',
      'ceclor',
      'cefadroxil',
      'duricef',
      'cefpodoxime',
      'cefotaxime',
      'ceftazidime',
      'fortum',
      'cefepime',
    ],
  },
  {
    id: 'carbapenem',
    keys: ['carbapenem'],
    members: ['meropenem', 'meronem', 'imipenem', 'ertapenem', 'invanz'],
  },
  {
    id: 'sulfonamide',
    keys: ['sulfa', 'sulpha', 'sulfonamide', 'sulphonamide'],
    members: ['sulfamethoxazole', 'sulphamethoxazole', 'co-trimoxazole', 'cotrimoxazole', 'bactrim', 'septrin', 'sulfasalazine', 'salazopyrin', 'sulfadiazine'],
  },
  {
    id: 'nsaid',
    keys: ['nsaid', 'ibuprofen', 'aspirin', 'diclofenac', 'naproxen'],
    members: [
      'ibuprofen',
      'brufen',
      'nurofen',
      'aspirin',
      'disprin',
      'diclofenac',
      'voltaren',
      'voltarol',
      'naproxen',
      'naprosyn',
      'mefenamic',
      'ponstan',
      'ketorolac',
      'indomethacin',
      'piroxicam',
      'celecoxib',
      'celebrex',
      'etoricoxib',
      'arcoxia',
      'ketoprofen',
    ],
  },
  {
    id: 'macrolide',
    keys: ['macrolide', 'erythromycin'],
    members: ['erythromycin', 'azithromycin', 'zithromax', 'clarithromycin', 'klacid'],
  },
  {
    id: 'quinolone',
    keys: ['quinolone', 'ciprofloxacin'],
    members: ['ciprofloxacin', 'ciprobay', 'levofloxacin', 'tavanic', 'ofloxacin', 'norfloxacin', 'moxifloxacin'],
  },
  {
    id: 'tetracycline',
    keys: ['tetracycline', 'doxycycline'],
    members: ['tetracycline', 'doxycycline', 'vibramycin', 'minocycline'],
  },
  {
    id: 'opioid',
    keys: ['opioid', 'codeine', 'morphine', 'tramadol'],
    members: ['codeine', 'tramadol', 'tramal', 'morphine', 'pethidine', 'oxycodone'],
  },
  {
    id: 'paracetamol',
    keys: ['paracetamol', 'acetaminophen'],
    members: ['paracetamol', 'acetaminophen', 'panadol', 'calpol'],
  },
];

/**
 * Families that sometimes react like the allergy's family. Most people with one of these allergies
 * take the related medicines safely, so this is a prompt to check, worded more softly than a match.
 */
const RELATED: Record<string, { family?: string; members?: string[] }[]> = {
  penicillin: [{ family: 'cephalosporin' }, { family: 'carbapenem' }],
  cephalosporin: [{ family: 'penicillin' }, { family: 'carbapenem' }],
  // Celecoxib is a sulfonamide; its label warns against it after a sulfonamide allergy.
  sulfonamide: [{ members: ['celecoxib', 'celebrex'] }],
};

export type Clash = { medicine: string; allergy: string; related?: boolean };

const clean = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .trim();

const familiesOf = (allergy: string) => FAMILIES.filter((f) => f.keys.some((k) => allergy.includes(k)) || f.members.some((m) => allergy.includes(m)));

const relatedMembers = (families: Family[]) =>
  families.flatMap((f) => (RELATED[f.id] ?? []).flatMap((r) => (r.family ? (FAMILIES.find((x) => x.id === r.family)?.members ?? []) : (r.members ?? []))));

/** Each medicine that may clash, with the allergy it may clash with. A match outranks a related family. */
export function allergyClashes(allergies: string[], medicines: (string | null | undefined)[]): Clash[] {
  const found: Clash[] = [];
  for (const raw of medicines) {
    if (!raw?.trim()) continue;
    const med = clean(raw);
    let maybe: Clash | null = null;
    let sure: Clash | null = null;
    for (const allergy of allergies) {
      const a = clean(allergy);
      if (a.length < 3) continue;
      const families = familiesOf(a);
      const direct = a.split(' ').some((word) => word.length >= 4 && med.includes(word));
      if (direct || families.some((f) => f.members.some((m) => med.includes(m)))) {
        sure = { medicine: raw.trim(), allergy: allergy.trim() };
        break;
      }
      if (!maybe && relatedMembers(families).some((m) => med.includes(m))) maybe = { medicine: raw.trim(), allergy: allergy.trim(), related: true };
    }
    if (sure ?? maybe) found.push((sure ?? maybe) as Clash);
  }
  return found;
}

export const clashText = (list: Clash[]) => {
  const sure = list.filter((c) => !c.related);
  const maybe = list.filter((c) => c.related);
  return [
    sure.length ? `Possible allergy: ${sure.map((c) => `${c.medicine} (allergic to ${c.allergy})`).join(', ')}.` : '',
    maybe.length ? `Possible cross-reaction, check before prescribing: ${maybe.map((c) => `${c.medicine} (related to ${c.allergy} allergy)`).join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
};
