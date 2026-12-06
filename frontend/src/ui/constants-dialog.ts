import '../styles/reference.css';
import { commands, type CommandDef } from '../commands/registry';
import { t } from '../i18n';
import { Dialog } from './dialogs';
import { el, escapeHtml, patchList, q, setText, setValue } from './dom';

export const CONSTANTS_SOURCE = 'CODATA 2022 recommended values (NIST), with the exact SI defining constants of 2019; standard pressure and temperatures as IUPAC defines them';

const NA = 6.02214076e23;
const KB = 1.380649e-23;
const H = 6.62607015e-34;
const E = 1.602176634e-19;
const C = 299792458;
const EH = 4.3597447222060e-18;
const BOHR = 5.29177210544e-11;

export interface Constant { key: string; name: string; symbol: string; value: number; unit: string; note: string }

export const CONSTANTS: Constant[] = [
  { key: 'na', name: 'Avogadro constant', symbol: 'N_A', value: NA, unit: 'mol⁻¹', note: 'exact' },
  { key: 'kb', name: 'Boltzmann constant', symbol: 'k', value: KB, unit: 'J K⁻¹', note: 'exact' },
  { key: 'r', name: 'Molar gas constant', symbol: 'R', value: NA * KB, unit: 'J mol⁻¹ K⁻¹', note: 'exact (N_A k)' },
  { key: 'f', name: 'Faraday constant', symbol: 'F', value: NA * E, unit: 'C mol⁻¹', note: 'exact (N_A e)' },
  { key: 'h', name: 'Planck constant', symbol: 'h', value: H, unit: 'J s', note: 'exact' },
  { key: 'c', name: 'Speed of light in vacuum', symbol: 'c', value: C, unit: 'm s⁻¹', note: 'exact' },
  { key: 'e', name: 'Elementary charge', symbol: 'e', value: E, unit: 'C', note: 'exact' },
  { key: 'eh', name: 'Hartree energy', symbol: 'E_h', value: EH, unit: 'J', note: 'CODATA 2022' },
  { key: 'a0', name: 'Bohr radius', symbol: 'a₀', value: BOHR, unit: 'm', note: 'CODATA 2022' },
  { key: 'p0', name: 'Standard pressure', symbol: 'p°', value: 100000, unit: 'Pa', note: 'IUPAC (1 bar)' },
  { key: 'atm', name: 'Standard atmosphere', symbol: 'atm', value: 101325, unit: 'Pa', note: 'exact' },
  { key: 't0', name: 'Standard temperature (STP)', symbol: 'T', value: 273.15, unit: 'K', note: 'IUPAC' },
  { key: 't298', name: 'Standard ambient temperature', symbol: 'T', value: 298.15, unit: 'K', note: 'IUPAC' },
];

type Quantity = 'energy' | 'length' | 'pressure' | 'temperature';
const KCAL = 4184;
const ENERGY: Record<string, number> = { 'kcal/mol': KCAL / NA, 'kJ/mol': 1000 / NA, eV: E, hartree: EH, 'cm⁻¹': H * C * 100, J: 1 };
const LENGTH: Record<string, number> = { Å: 1e-10, nm: 1e-9, pm: 1e-12, bohr: BOHR, m: 1 };
const PRESSURE: Record<string, number> = { Pa: 1, kPa: 1000, bar: 1e5, atm: 101325, Torr: 101325 / 760, psi: 6894.757293168 };
const TEMPS = ['K', '°C', '°F'];
const UNITS: Record<Quantity, string[]> = { energy: Object.keys(ENERGY), length: Object.keys(LENGTH), pressure: Object.keys(PRESSURE), temperature: TEMPS };

const toK = (v: number, u: string): number => (u === 'K' ? v : u === '°C' ? v + 273.15 : (v - 32) * 5 / 9 + 273.15);
const fromK = (k: number, u: string): number => (u === 'K' ? k : u === '°C' ? k - 273.15 : (k - 273.15) * 9 / 5 + 32);

export function convert(q: Quantity, value: number, from: string, to: string): number {
  if (q === 'temperature') return fromK(toK(value, from), to);
  const table = q === 'energy' ? ENERGY : q === 'length' ? LENGTH : PRESSURE;
  return value * table[from] / table[to];
}

export function sig(v: number, digits = 7): string {
  if (!Number.isFinite(v)) return '';
  if (v !== 0 && (Math.abs(v) >= 1e7 || Math.abs(v) < 1e-4)) return v.toExponential(digits - 1);
  return String(Number(v.toPrecision(digits)));
}

class ConstantsDialog extends Dialog {
  private readonly quantity = el<HTMLSelectElement>(`<select class="fc-input">${(['energy', 'length', 'pressure', 'temperature'] as const).map((k) => `<option value="${k}">${escapeHtml(t(k === 'energy' ? 'Energy' : k === 'length' ? 'Length' : k === 'pressure' ? 'Pressure' : 'Temperature'))}</option>`).join('')}</select>`);
  private readonly value = el<HTMLInputElement>('<input class="fc-input" type="number" step="any" value="1">');
  private readonly from = el<HTMLSelectElement>('<select class="fc-input"></select>');
  private readonly results = el('<ul class="fc-const-results" aria-live="polite"></ul>');

  constructor() {
    super(t('Constants and Units'), 520);
    const table = el(`<table class="fc-const-table"><thead><tr><th>${escapeHtml(t('Constant'))}</th><th>${escapeHtml(t('Value'))}</th><th>${escapeHtml(t('Unit'))}</th></tr></thead><tbody></tbody></table>`);
    const body = q(table, 'tbody');
    for (const c of CONSTANTS) {
      const tr = el(`<tr><td></td><td translate="no"></td><td translate="no"></td></tr>`);
      const cells = tr.querySelectorAll('td');
      cells[0].textContent = t(`${c.name} (${c.symbol})`);
      cells[1].textContent = sig(c.value, 11);
      cells[2].textContent = c.unit;
      cells[0].title = t(c.note);
      body.appendChild(tr);
    }
    this.body.appendChild(table);
    const conv = el(`<div class="fc-const-conv"><div class="fc-const-row"></div></div>`);
    const row = q(conv, '.fc-const-row');
    row.append(this.quantity, this.value, this.from);
    conv.appendChild(this.results);
    this.body.appendChild(conv);
    const about = el('<p class="fc-note"></p>');
    setText(about, t(`Source: ${CONSTANTS_SOURCE}. Energies per mole use N_A; 1 kcal = 4.184 kJ (thermochemical).`));
    this.body.appendChild(about);
    this.button(t('Close'), 'primary', () => this.close());
    this.quantity.addEventListener('change', () => { this.fillUnits(); this.compute(); });
    this.value.addEventListener('input', () => this.compute());
    this.from.addEventListener('change', () => this.compute());
    this.fillUnits();
    this.compute();
  }

  private fillUnits(): void {
    const list = UNITS[this.quantity.value as Quantity];
    this.from.replaceChildren(...list.map((u) => { const o = document.createElement('option'); o.value = u; o.textContent = u; return o; }));
    setValue(this.from, this.quantity.value === 'energy' ? 'hartree' : list[0]);
  }

  private compute(): void {
    const qn = this.quantity.value as Quantity;
    const v = Number(this.value.value);
    const items = UNITS[qn].filter((u) => u !== this.from.value);
    const update = (n: HTMLElement, u: string): void => {
      setText(q(n, 'b'), Number.isFinite(v) ? sig(convert(qn, v, this.from.value, u)) : '');
      setText(q(n, 'span'), u);
    };
    patchList(this.results, items, {
      key: (u) => `${qn}:${u}`,
      create: (u) => { const n = el('<li><b translate="no"></b> <span translate="no"></span></li>'); update(n, u); return n; },
      update,
    });
  }

  show(quantity?: Quantity, value?: number, from?: string): void {
    if (quantity) { this.quantity.value = quantity; this.fillUnits(); }
    if (value !== undefined) this.value.value = String(value);
    if (from && UNITS[this.quantity.value as Quantity].includes(from)) this.from.value = from;
    this.compute();
    this.open(this.value);
  }
}

let dialog: ConstantsDialog | null = null;

export function openConstants(quantity?: Quantity, value?: number, from?: string): void {
  dialog ??= new ConstantsDialog();
  dialog.show(quantity, value, from);
}

export function registerConstants(): () => void {
  const def: CommandDef = {
    id: 'constants-units', label: () => t('Constants and Units...'), group: 'View',
    description: 'Shows physical constants from CODATA 2022 (Avogadro, Boltzmann, gas, Faraday and Planck constants, speed of light, elementary charge, hartree, Bohr radius, standard pressure and temperatures) and converts energy (kcal/mol, kJ/mol, eV, hartree, cm⁻¹, J), length, pressure and temperature. With quantity, value and from it answers the conversions.',
    params: {
      quantity: { type: 'string', enum: ['energy', 'length', 'pressure', 'temperature'], description: 'What to convert' },
      value: { type: 'number', description: 'Value to convert' },
      from: { type: 'string', description: 'Unit of the value, such as hartree' },
    },
    run: (params) => {
      const qn = typeof params?.quantity === 'string' && params.quantity in UNITS ? params.quantity as Quantity : undefined;
      const v = typeof params?.value === 'number' ? params.value : undefined;
      const from = typeof params?.from === 'string' ? params.from : undefined;
      openConstants(qn, v, from);
      if (qn && v !== undefined && from && UNITS[qn].includes(from)) {
        return Object.fromEntries(UNITS[qn].filter((u) => u !== from).map((u) => [u, Number(sig(convert(qn, v, from, u)))]));
      }
      return null;
    },
  };
  return commands.register(def);
}
