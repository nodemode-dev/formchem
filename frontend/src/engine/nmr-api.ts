import { post } from '../io/api';
import { live } from '../io/live';
import { docUrl } from './client';
import type { Id, SpectrumObject } from './model';
import type { Transaction } from './ops';

export type NmrNucleus = '1H' | '13C';

export interface NmrWarning { code: string; text: string; atoms?: Id[] }

export interface NmrPrediction {
  nucleus: NmrNucleus;
  frequency: number;
  method: string;
  version: string;
  journal: string;
  warnings: NmrWarning[];
}

export interface PredictedSpectrumAnswer {
  changed: boolean;
  tx: Transaction | null;
  rev: number;
  id: Id;
  object: SpectrumObject;
  prediction: NmrPrediction;
}

export interface RefreshAnswer {
  changed: boolean;
  tx: Transaction | null;
  rev: number;
  id: Id;
  prediction: NmrPrediction;
}

const withClient = (body: Record<string, unknown>): Record<string, unknown> => (live.clientId ? { ...body, client: live.clientId } : body);

export const nmrApi = {
  predictSpectrum: (doc: Id, object: Id, nucleus: NmrNucleus, frequency?: number): Promise<PredictedSpectrumAnswer> =>
    post<PredictedSpectrumAnswer>(docUrl(doc, 'nmr/predict-spectrum'), withClient({ object, nucleus, ...(frequency ? { frequency } : {}) })),
  refresh: (doc: Id, object: Id): Promise<RefreshAnswer> => post<RefreshAnswer>(docUrl(doc, 'nmr/refresh'), withClient({ object })),
};
