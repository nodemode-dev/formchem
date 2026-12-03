const COLOURS: Readonly<Record<string, string>> = Object.freeze({
  H: '#f2f2f2', He: '#d9ffff', Li: '#cc80ff', Be: '#c2ff00', B: '#ffb5b5', C: '#909090', N: '#3050f8', O: '#ff0d0d', F: '#90e050', Ne: '#b3e3f5',
  Na: '#ab5cf2', Mg: '#8aff00', Al: '#bfa6a6', Si: '#f0c8a0', P: '#ff8000', S: '#e6c619', Cl: '#1ff01f', Ar: '#80d1e3',
  K: '#8f40d4', Ca: '#3dff00', Ti: '#bfc2c7', Cr: '#8a99c7', Mn: '#9c7ac7', Fe: '#e06633', Co: '#f090a0', Ni: '#50d050', Cu: '#c88033', Zn: '#7d80b0',
  Ga: '#c28f8f', Ge: '#668f8f', As: '#bd80e3', Se: '#ffa100', Br: '#a62929', Kr: '#5cb8d1', Rb: '#702eb0', Sr: '#00ff00',
  Ru: '#248f8f', Rh: '#0a7d8c', Pd: '#006985', Ag: '#c0c0c0', Cd: '#ffd98f', Sn: '#668080', Sb: '#9e63b5', Te: '#d47a00', I: '#940094', Xe: '#429eb0',
  Cs: '#57178f', Ba: '#00c900', Pt: '#d0d0e0', Au: '#ffd123', Hg: '#b8b8d0', Pb: '#575961', Bi: '#9e4fb5',
});

const VDW: Readonly<Record<string, number>> = Object.freeze({
  H: 1.2, He: 1.4, Li: 1.82, B: 1.92, C: 1.7, N: 1.55, O: 1.52, F: 1.47, Ne: 1.54, Na: 2.27, Mg: 1.73, Al: 1.84, Si: 2.1, P: 1.8, S: 1.8, Cl: 1.75, Ar: 1.88,
  K: 2.75, Ca: 2.31, Ni: 1.63, Cu: 1.4, Zn: 1.39, Ga: 1.87, Ge: 2.11, As: 1.85, Se: 1.9, Br: 1.85, Kr: 2.02, Pd: 1.63, Ag: 1.72, Cd: 1.58,
  Sn: 2.17, Sb: 2.06, Te: 2.06, I: 1.98, Xe: 2.16, Pt: 1.75, Au: 1.66, Hg: 1.55, Pb: 2.02, Bi: 2.07,
});

const OTHER = '#ff1493';
const OTHER_RADIUS = 2.0;

export const ELEMENT_COLOURS_3D = COLOURS;

export const canonicalSymbol = (raw: string): string => (raw ? raw[0].toUpperCase() + raw.slice(1).toLowerCase() : raw);

export const colour3d = (symbol: string): string => COLOURS[canonicalSymbol(symbol)] ?? OTHER;

export const vdwRadius = (symbol: string): number => VDW[canonicalSymbol(symbol)] ?? OTHER_RADIUS;

export function rgb3d(symbol: string): [number, number, number] {
  const hex = colour3d(symbol).slice(1);
  return [parseInt(hex.slice(0, 2), 16) / 255, parseInt(hex.slice(2, 4), 16) / 255, parseInt(hex.slice(4, 6), 16) / 255];
}
