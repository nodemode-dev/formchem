import { language, t } from '../../i18n';

function names(): Record<string, string> {
  return {
    H: t('Hydrogen'), He: t('Helium'), Li: t('Lithium'), Be: t('Beryllium'), B: t('Boron'), C: t('Carbon'), N: t('Nitrogen'), O: t('Oxygen'),
    F: t('Fluorine'), Ne: t('Neon'), Na: t('Sodium'), Mg: t('Magnesium'), Al: t('Aluminium'), Si: t('Silicon'), P: t('Phosphorus'), S: t('Sulfur'),
    Cl: t('Chlorine'), Ar: t('Argon'), K: t('Potassium'), Ca: t('Calcium'), Sc: t('Scandium'), Ti: t('Titanium'), V: t('Vanadium'), Cr: t('Chromium'),
    Mn: t('Manganese'), Fe: t('Iron'), Co: t('Cobalt'), Ni: t('Nickel'), Cu: t('Copper'), Zn: t('Zinc'), Ga: t('Gallium'), Ge: t('Germanium'),
    As: t('Arsenic'), Se: t('Selenium'), Br: t('Bromine'), Kr: t('Krypton'), Rb: t('Rubidium'), Sr: t('Strontium'), Y: t('Yttrium'), Zr: t('Zirconium'),
    Nb: t('Niobium'), Mo: t('Molybdenum'), Tc: t('Technetium'), Ru: t('Ruthenium'), Rh: t('Rhodium'), Pd: t('Palladium'), Ag: t('Silver'), Cd: t('Cadmium'),
    In: t('Indium'), Sn: t('Tin'), Sb: t('Antimony'), Te: t('Tellurium'), I: t('Iodine'), Xe: t('Xenon'), Cs: t('Caesium'), Ba: t('Barium'),
    La: t('Lanthanum'), Ce: t('Cerium'), Pr: t('Praseodymium'), Nd: t('Neodymium'), Pm: t('Promethium'), Sm: t('Samarium'), Eu: t('Europium'), Gd: t('Gadolinium'),
    Tb: t('Terbium'), Dy: t('Dysprosium'), Ho: t('Holmium'), Er: t('Erbium'), Tm: t('Thulium'), Yb: t('Ytterbium'), Lu: t('Lutetium'), Hf: t('Hafnium'),
    Ta: t('Tantalum'), W: t('Tungsten'), Re: t('Rhenium'), Os: t('Osmium'), Ir: t('Iridium'), Pt: t('Platinum'), Au: t('Gold'), Hg: t('Mercury'),
    Tl: t('Thallium'), Pb: t('Lead'), Bi: t('Bismuth'), Po: t('Polonium'), At: t('Astatine'), Rn: t('Radon'), Fr: t('Francium'), Ra: t('Radium'),
    Ac: t('Actinium'), Th: t('Thorium'), Pa: t('Protactinium'), U: t('Uranium'), Np: t('Neptunium'), Pu: t('Plutonium'), Am: t('Americium'), Cm: t('Curium'),
    Bk: t('Berkelium'), Cf: t('Californium'), Es: t('Einsteinium'), Fm: t('Fermium'), Md: t('Mendelevium'), No: t('Nobelium'), Lr: t('Lawrencium'), Rf: t('Rutherfordium'),
    Db: t('Dubnium'), Sg: t('Seaborgium'), Bh: t('Bohrium'), Hs: t('Hassium'), Mt: t('Meitnerium'), Ds: t('Darmstadtium'), Rg: t('Roentgenium'), Cn: t('Copernicium'),
    Nh: t('Nihonium'), Fl: t('Flerovium'), Mc: t('Moscovium'), Lv: t('Livermorium'), Ts: t('Tennessine'), Og: t('Oganesson'),
    '*': t('Any atom'), 'R#': t('R-group'),
  };
}

let cached: { lang: string; map: Record<string, string> } | null = null;

export function elementName(symbol: string): string {
  const lang = language();
  if (!cached || cached.lang !== lang) cached = { lang, map: names() };
  return cached.map[symbol] ?? symbol;
}
