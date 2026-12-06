export const ELEMENT_SOURCE = {
  name: 'PubChem Periodic Table of Elements (NCBI, public domain)',
  url: 'https://pubchem.ncbi.nlm.nih.gov/periodic-table/',
  retrieved: '2026-12-05',
  fields: 'names, electron configurations, Pauling electronegativity, common oxidation states, standard state and group block',
};

export const WEIGHT_SOURCE = {
  name: 'IUPAC CIAAW standard atomic weights, intervals for the twelve elements that have them',
  year: '2021',
  fallback: 'single values from RDKit\'s periodic table for every other element',
};

export const ISOTOPE_SOURCE = 'RDKit periodic table (isotope masses and natural abundances), version reported by the engine';
export const RADII_SOURCE = 'RDKit periodic table (covalent and van der Waals radii, Å), version reported by the engine';

export const WEIGHT_INTERVALS: Record<string, [number, number]> = {
  H: [1.00784, 1.00811], Li: [6.938, 6.997], B: [10.806, 10.821], C: [12.0096, 12.0116], N: [14.00643, 14.00728], O: [15.99903, 15.99977],
  Mg: [24.304, 24.307], Si: [28.084, 28.086], S: [32.059, 32.076], Cl: [35.446, 35.457], Br: [79.901, 79.907], Tl: [204.382, 204.385],
};

const ROWS = `H|Hydrogen|1s1|2.2|+1,-1|Gas|Nonmetal
He|Helium|1s2||0|Gas|Noble gas
Li|Lithium|[He]2s1|0.98|+1|Solid|Alkali metal
Be|Beryllium|[He]2s2|1.57|+2|Solid|Alkaline earth metal
B|Boron|[He]2s2 2p1|2.04|+3|Solid|Metalloid
C|Carbon|[He]2s2 2p2|2.55|+4,+2,-4|Solid|Nonmetal
N|Nitrogen|[He]2s2 2p3|3.04|+5,+4,+3,+2,+1,-1,-2,-3|Gas|Nonmetal
O|Oxygen|[He]2s2 2p4|3.44|-2|Gas|Nonmetal
F|Fluorine|[He]2s2 2p5|3.98|-1|Gas|Halogen
Ne|Neon|[He]2s2 2p6||0|Gas|Noble gas
Na|Sodium|[Ne]3s1|0.93|+1|Solid|Alkali metal
Mg|Magnesium|[Ne]3s2|1.31|+2|Solid|Alkaline earth metal
Al|Aluminum|[Ne]3s2 3p1|1.61|+3|Solid|Post-transition metal
Si|Silicon|[Ne]3s2 3p2|1.9|+4,+2,-4|Solid|Metalloid
P|Phosphorus|[Ne]3s2 3p3|2.19|+5,+3,-3|Solid|Nonmetal
S|Sulfur|[Ne]3s2 3p4|2.58|+6,+4,-2|Solid|Nonmetal
Cl|Chlorine|[Ne]3s2 3p5|3.16|+7,+5,+1,-1|Gas|Halogen
Ar|Argon|[Ne]3s2 3p6||0|Gas|Noble gas
K|Potassium|[Ar]4s1|0.82|+1|Solid|Alkali metal
Ca|Calcium|[Ar]4s2|1|+2|Solid|Alkaline earth metal
Sc|Scandium|[Ar]4s2 3d1|1.36|+3|Solid|Transition metal
Ti|Titanium|[Ar]4s2 3d2|1.54|+4,+3,+2|Solid|Transition metal
V|Vanadium|[Ar]4s2 3d3|1.63|+5,+4,+3,+2|Solid|Transition metal
Cr|Chromium|[Ar]3d5 4s1|1.66|+6,+3,+2|Solid|Transition metal
Mn|Manganese|[Ar]4s2 3d5|1.55|+7,+4,+3,+2|Solid|Transition metal
Fe|Iron|[Ar]4s2 3d6|1.83|+3,+2|Solid|Transition metal
Co|Cobalt|[Ar]4s2 3d7|1.88|+3,+2|Solid|Transition metal
Ni|Nickel|[Ar]4s2 3d8|1.91|+3,+2|Solid|Transition metal
Cu|Copper|[Ar]4s1 3d10|1.9|+2,+1|Solid|Transition metal
Zn|Zinc|[Ar]4s2 3d10|1.65|+2|Solid|Transition metal
Ga|Gallium|[Ar]4s2 3d10 4p1|1.81|+3|Solid|Post-transition metal
Ge|Germanium|[Ar]4s2 3d10 4p2|2.01|+4,+2|Solid|Metalloid
As|Arsenic|[Ar]4s2 3d10 4p3|2.18|+5,+3,-3|Solid|Metalloid
Se|Selenium|[Ar]4s2 3d10 4p4|2.55|+6,+4,-2|Solid|Nonmetal
Br|Bromine|[Ar]4s2 3d10 4p5|2.96|+5,+1,-1|Liquid|Halogen
Kr|Krypton|[Ar]4s2 3d10 4p6|3|0|Gas|Noble gas
Rb|Rubidium|[Kr]5s1|0.82|+1|Solid|Alkali metal
Sr|Strontium|[Kr]5s2|0.95|+2|Solid|Alkaline earth metal
Y|Yttrium|[Kr]5s2 4d1|1.22|+3|Solid|Transition metal
Zr|Zirconium|[Kr]5s2 4d2|1.33|+4|Solid|Transition metal
Nb|Niobium|[Kr]5s1 4d4|1.6|+5,+3|Solid|Transition metal
Mo|Molybdenum|[Kr]5s1 4d5|2.16|+6|Solid|Transition metal
Tc|Technetium|[Kr]5s2 4d5|1.9|+7,+6,+4|Solid|Transition metal
Ru|Ruthenium|[Kr]5s1 4d7|2.2|+3|Solid|Transition metal
Rh|Rhodium|[Kr]5s1 4d8|2.28|+3|Solid|Transition metal
Pd|Palladium|[Kr]4d10|2.2|+3,+2|Solid|Transition metal
Ag|Silver|[Kr]5s1 4d10|1.93|+1|Solid|Transition metal
Cd|Cadmium|[Kr]5s2 4d10|1.69|+2|Solid|Transition metal
In|Indium|[Kr]5s2 4d10 5p1|1.78|+3|Solid|Post-transition metal
Sn|Tin|[Kr]5s2 4d10 5p2|1.96|+4,+2|Solid|Post-transition metal
Sb|Antimony|[Kr]5s2 4d10 5p3|2.05|+5,+3,-3|Solid|Metalloid
Te|Tellurium|[Kr]5s2 4d10 5p4|2.1|+6,+4,-2|Solid|Metalloid
I|Iodine|[Kr]5s2 4d10 5p5|2.66|+7,+5,+1,-1|Solid|Halogen
Xe|Xenon|[Kr]5s2 4d10 5p6|2.6|0|Gas|Noble gas
Cs|Cesium|[Xe]6s1|0.79|+1|Solid|Alkali metal
Ba|Barium|[Xe]6s2|0.89|+2|Solid|Alkaline earth metal
La|Lanthanum|[Xe]6s2 5d1|1.1|+3|Solid|Lanthanide
Ce|Cerium|[Xe]6s2 4f1 5d1|1.12|+4,+3|Solid|Lanthanide
Pr|Praseodymium|[Xe]6s2 4f3|1.13|+3|Solid|Lanthanide
Nd|Neodymium|[Xe]6s2 4f4|1.14|+3|Solid|Lanthanide
Pm|Promethium|[Xe]6s2 4f5||+3|Solid|Lanthanide
Sm|Samarium|[Xe]6s2 4f6|1.17|+3,+2|Solid|Lanthanide
Eu|Europium|[Xe]6s2 4f7||+3,+2|Solid|Lanthanide
Gd|Gadolinium|[Xe]6s2 4f7 5d1|1.2|+3|Solid|Lanthanide
Tb|Terbium|[Xe]6s2 4f9||+3|Solid|Lanthanide
Dy|Dysprosium|[Xe]6s2 4f10|1.22|+3|Solid|Lanthanide
Ho|Holmium|[Xe]6s2 4f11|1.23|+3|Solid|Lanthanide
Er|Erbium|[Xe]6s2 4f12|1.24|+3|Solid|Lanthanide
Tm|Thulium|[Xe]6s2 4f13|1.25|+3|Solid|Lanthanide
Yb|Ytterbium|[Xe]6s2 4f14||+3,+2|Solid|Lanthanide
Lu|Lutetium|[Xe]6s2 4f14 5d1|1.27|+3|Solid|Lanthanide
Hf|Hafnium|[Xe]6s2 4f14 5d2|1.3|+4|Solid|Transition metal
Ta|Tantalum|[Xe]6s2 4f14 5d3|1.5|+5|Solid|Transition metal
W|Tungsten|[Xe]6s2 4f14 5d4|2.36|+6|Solid|Transition metal
Re|Rhenium|[Xe]6s2 4f14 5d5|1.9|+7,+6,+4|Solid|Transition metal
Os|Osmium|[Xe]6s2 4f14 5d6|2.2|+4,+3|Solid|Transition metal
Ir|Iridium|[Xe]6s2 4f14 5d7|2.2|+4,+3|Solid|Transition metal
Pt|Platinum|[Xe]6s1 4f14 5d9|2.28|+4,+2|Solid|Transition metal
Au|Gold|[Xe]6s1 4f14 5d10|2.54|+3,+1|Solid|Transition metal
Hg|Mercury|[Xe]6s2 4f14 5d10|2|+2,+1|Liquid|Transition metal
Tl|Thallium|[Xe]6s2 4f14 5d10 6p1|1.62|+3,+1|Solid|Post-transition metal
Pb|Lead|[Xe]6s2 4f14 5d10 6p2|2.33|+4,+2|Solid|Post-transition metal
Bi|Bismuth|[Xe]6s2 4f14 5d10 6p3|2.02|+5,+3|Solid|Post-transition metal
Po|Polonium|[Xe]6s2 4f14 5d10 6p4|2|+4,+2|Solid|Metalloid
At|Astatine|[Xe]6s2 4f14 5d10 6p5|2.2|+7,+5,+3,+1,-1|Solid|Halogen
Rn|Radon|[Xe]6s2 4f14 5d10 6p6||0|Gas|Noble gas
Fr|Francium|[Rn]7s1|0.7|+1|Solid|Alkali metal
Ra|Radium|[Rn]7s2|0.9|+2|Solid|Alkaline earth metal
Ac|Actinium|[Rn]7s2 6d1|1.1|+3|Solid|Actinide
Th|Thorium|[Rn]7s2 6d2|1.3|+4|Solid|Actinide
Pa|Protactinium|[Rn]7s2 5f2 6d1|1.5|+5,+4|Solid|Actinide
U|Uranium|[Rn]7s2 5f3 6d1|1.38|+6,+5,+4,+3|Solid|Actinide
Np|Neptunium|[Rn]7s2 5f4 6d1|1.36|+6,+5,+4,+3|Solid|Actinide
Pu|Plutonium|[Rn]7s2 5f6|1.28|+6,+5,+4,+3|Solid|Actinide
Am|Americium|[Rn]7s2 5f7|1.3|+6,+5,+4,+3|Solid|Actinide
Cm|Curium|[Rn]7s2 5f7 6d1|1.3|+3|Solid|Actinide
Bk|Berkelium|[Rn]7s2 5f9|1.3|+4,+3|Solid|Actinide
Cf|Californium|[Rn]7s2 5f10|1.3|+3|Solid|Actinide
Es|Einsteinium|[Rn]7s2 5f11|1.3|+3|Solid|Actinide
Fm|Fermium|[Rn]5f12 7s2|1.3|+3|Solid|Actinide
Md|Mendelevium|[Rn]7s2 5f13|1.3|+3,+2|Solid|Actinide
No|Nobelium|[Rn]7s2 5f14|1.3|+3,+2|Solid|Actinide
Lr|Lawrencium|[Rn]7s2 5f14 6d1|1.3|+3|Solid|Actinide
Rf|Rutherfordium|[Rn]7s2 5f14 6d2||+4|Solid|Transition metal
Db|Dubnium|[Rn]7s2 5f14 6d3||+5,+4,+3|Solid|Transition metal
Sg|Seaborgium|[Rn]7s2 5f14 6d4||+6,+5,+4,+3,0|Solid|Transition metal
Bh|Bohrium|[Rn]7s2 5f14 6d5||+7,+5,+4,+3|Solid|Transition metal
Hs|Hassium|[Rn]7s2 5f14 6d6||+8,+6,+5,+4,+3,+2|Solid|Transition metal
Mt|Meitnerium|[Rn]7s2 5f14 6d7 (calculated)||+9,+8,+6,+4,+3,+1|Solid|Transition metal
Ds|Darmstadtium|[Rn]7s2 5f14 6d8 (predicted)||+8,+6,+4,+2,0|Expected solid|Transition metal
Rg|Roentgenium|[Rn]7s2 5f14 6d9 (predicted)||+5,+3,+1,-1|Expected solid|Transition metal
Cn|Copernicium|[Rn]7s2 5f14 6d10 (predicted)||+2,+1,0|Expected solid|Transition metal
Nh|Nihonium|[Rn]5f14 6d10 7s2 7p1 (predicted)|||Expected solid|Post-transition metal
Fl|Flerovium|[Rn]7s2 7p2 5f14 6d10 (predicted)||+6,+4,+2,+1,0|Expected solid|Post-transition metal
Mc|Moscovium|[Rn]7s2 7p3 5f14 6d10 (predicted)||+3,+1|Expected solid|Post-transition metal
Lv|Livermorium|[Rn]7s2 7p4 5f14 6d10 (predicted)||+4,+2,-2|Expected solid|Post-transition metal
Ts|Tennessine|[Rn]7s2 7p5 5f14 6d10 (predicted)||+5,+3,+1,-1|Expected solid|Halogen
Og|Oganesson|[Rn]7s2 7p6 5f14 6d10 (predicted)||+6,+4,+2,+1,0,-1|Expected solid|Noble gas`;

export interface ElementInfo {
  z: number; symbol: string; name: string; config: string; en: number | null; oxidation: string; phase: string; block: string;
  row: number; col: number; period: number; group: number | null;
}

function place(z: number): { row: number; col: number; period: number; group: number | null } {
  const starts = [1, 3, 11, 19, 37, 55, 87, 119];
  const period = starts.findIndex((s, i) => z >= s && z < starts[i + 1]) + 1;
  const k = z - starts[period - 1];
  if (period === 1) return z === 1 ? { row: 1, col: 1, period, group: 1 } : { row: 1, col: 18, period, group: 18 };
  if (period <= 3) {
    const col = k < 2 ? k + 1 : k + 11;
    return { row: period, col, period, group: col };
  }
  if (period <= 5) return { row: period, col: k + 1, period, group: k + 1 };
  if (k < 2) return { row: period, col: k + 1, period, group: k + 1 };
  if (k < 17) return { row: period + 3, col: k + 1, period, group: null };
  const col = k - 14 + 1;
  return { row: period, col, period, group: col };
}

export const ELEMENTS: ElementInfo[] = ROWS.split('\n').map((line, i) => {
  const [symbol, name, config, en, oxidation, phase, block] = line.split('|');
  return { z: i + 1, symbol, name, config, en: en ? Number(en) : null, oxidation, phase, block, ...place(i + 1) };
});
