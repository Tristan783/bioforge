import type { SerializedWorldState } from '../shared/types';
import { stringifyBioForgeJson } from './validation';

/** Déclenche le téléchargement navigateur d'un fichier `.bioforge.json`. */
export function downloadWorldFile(state: SerializedWorldState, filename: string): void {
  const json = stringifyBioForgeJson(state);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

/** Lit un fichier local déposé ou sélectionné en UTF-8. */
export function readFileAsText(file: File): Promise<string> {
  return file.text();
}
