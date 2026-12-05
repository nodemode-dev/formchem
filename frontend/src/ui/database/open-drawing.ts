import { session } from '../../engine/session';
import { upload } from '../../io/api';

const UPLOAD_URL = '/api/documents/upload';

const fileName = (title: string): string => `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Record'}.mol`;

export async function openMolfileAsDrawing(molfile: string, title: string): Promise<void> {
  const file = new File([molfile], fileName(title), { type: 'chemical/x-mdl-molfile' });
  const info = await upload<{ id: string }>(UPLOAD_URL, [file], 'file');
  const client = await session.attach(info.id);
  session.activate(client.id);
}
