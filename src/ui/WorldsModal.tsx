import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  FolderArchive,
  Pencil,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SEASON_METADATA } from '../engine/seasons';
import { MAP_SIZE_DIMENSIONS, type SavedWorldMeta, type SimulationSnapshot } from '../shared/types';

interface WorldsModalProps {
  open: boolean;
  snapshot: SimulationSnapshot | null;
  worlds: SavedWorldMeta[];
  busy: boolean;
  lastAutosaveAt: string | null;
  indexedDbReady: boolean;
  onClose: () => void;
  onSaveManual: (name: string) => Promise<void>;
  onLoadWorld: (id: string) => Promise<void>;
  onExportWorld: (id?: string) => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  onRenameWorld: (id: string, name: string) => Promise<void>;
  onDuplicateWorld: (id: string) => Promise<void>;
  onDeleteWorld: (id: string) => Promise<void>;
  onShareLink: () => Promise<boolean> | boolean;
}

function formatSavedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WorldsModal({
  open,
  snapshot,
  worlds,
  busy,
  lastAutosaveAt,
  indexedDbReady,
  onClose,
  onSaveManual,
  onLoadWorld,
  onExportWorld,
  onImportFile,
  onRenameWorld,
  onDuplicateWorld,
  onDeleteWorld,
  onShareLink,
}: WorldsModalProps) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const [dragOverZone, setDragOverZone] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!linkCopied) return;
    const timer = setTimeout(() => setLinkCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [linkCopied]);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setDragOverZone(false);
    }
  }, [open]);

  if (!open) return null;

  const autosaveMeta = worlds.find((w) => w.isAutosave) ?? null;
  const manualWorlds = worlds.filter((w) => !w.isAutosave);
  const currentSeed = snapshot?.config.seed ?? 'bioforge';
  const currentTick = snapshot?.tick ?? 0;
  const currentYear = snapshot?.season.year ?? 1;

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackName = `${currentSeed} · An ${currentYear}`;
    await onSaveManual(newName.trim() || fallbackName);
    setNewName('');
  };

  const handleStartRename = (meta: SavedWorldMeta) => {
    setEditingId(meta.id);
    setEditingName(meta.name);
  };

  const handleConfirmRename = async (id: string) => {
    if (editingName.trim()) {
      await onRenameWorld(id, editingName.trim());
    }
    setEditingId(null);
  };

  const handleShareClick = async () => {
    const ok = await onShareLink();
    if (ok) {
      setLinkCopied(true);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await onImportFile(file);
    }
  };

  const handleDropZone = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverZone(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await onImportFile(file);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <section
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900/95 p-5 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <FolderArchive className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-white">
                Mondes, Sauvegardes & Partage
              </h2>
              <p className="font-mono text-[11px] text-slate-400">
                Monde actif : {currentSeed} · An {currentYear} · Tick{' '}
                {currentTick.toLocaleString('fr-FR')}
                {lastAutosaveAt ? ` · Autosave ${formatSavedDate(lastAutosaveAt)}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            title="Fermer la fenêtre Mondes"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Barre d'actions rapides */}
        <div className="mb-4 grid gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 md:grid-cols-[1fr_auto]">
          <form onSubmit={handleSaveSubmit} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`Nom de la sauvegarde (ex. ${currentSeed} · An ${currentYear})`}
              className="min-w-48 flex-1 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-100 outline-none transition focus:border-sky-400"
              disabled={busy || !indexedDbReady}
            />
            <button
              type="submit"
              disabled={busy || !indexedDbReady}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Sauvegarder ce monde</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onExportWorld()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              title="Télécharger l'état complet du monde courant en .bioforge.json"
            >
              <Download className="h-3.5 w-3.5 text-emerald-300" />
              <span>Exporter .bioforge.json</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
              title="Charger un fichier .bioforge.json depuis votre ordinateur"
            >
              <Upload className="h-3.5 w-3.5 text-sky-300" />
              <span>Importer</span>
            </button>

            <button
              type="button"
              onClick={handleShareClick}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                linkCopied
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-700 bg-slate-800/90 text-sky-300 hover:bg-slate-700'
              }`}
              title="Copier le lien URL contenant la graine et les paramètres de monde"
            >
              {linkCopied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
              <span>{linkCopied ? 'Lien copié !' : 'Copier le lien'}</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.bioforge.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 space-y-4 overflow-y-auto pr-1">
          {!indexedDbReady && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200">
              IndexedDB est indisponible dans ce contexte : la bibliothèque locale est désactivée,
              mais l'export et l'import de fichiers `.bioforge.json` restent pleinement actifs.
            </div>
          )}

          {/* Carte Autosave */}
          {autosaveMeta && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Sauvegarde automatique (dernière session)</span>
                </div>
                <span className="flex items-center gap-1 font-mono text-[11px] text-slate-400">
                  <Clock className="h-3 w-3" />
                  {formatSavedDate(autosaveMeta.savedAt)}
                </span>
              </div>

              <WorldCardRow
                meta={autosaveMeta}
                busy={busy}
                isEditing={false}
                editingName=""
                onChangeEditingName={() => {}}
                onStartRename={() => {}}
                onConfirmRename={() => {}}
                onCancelRename={() => {}}
                onLoad={() => onLoadWorld(autosaveMeta.id)}
                onExport={() => onExportWorld(autosaveMeta.id)}
                onDuplicate={() => onDuplicateWorld(autosaveMeta.id)}
                onDelete={() => onDeleteWorld(autosaveMeta.id)}
                allowMutate={false}
              />
            </div>
          )}

          {/* Bibliothèque manuelle */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Bibliothèque locale ({manualWorlds.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Tout monde chargé démarre en pause pour inspection
              </span>
            </div>

            {manualWorlds.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 px-4 py-6 text-center text-xs text-slate-400">
                Aucune sauvegarde nommée pour le moment. Donne un nom ci-dessus et clique sur{' '}
                <span className="font-semibold text-emerald-300">Sauvegarder ce monde</span>.
              </div>
            ) : (
              <div className="space-y-2.5">
                {manualWorlds.map((meta) => (
                  <WorldCardRow
                    key={meta.id}
                    meta={meta}
                    busy={busy}
                    isEditing={editingId === meta.id}
                    editingName={editingName}
                    onChangeEditingName={setEditingName}
                    onStartRename={() => handleStartRename(meta)}
                    onConfirmRename={() => handleConfirmRename(meta.id)}
                    onCancelRename={() => setEditingId(null)}
                    onLoad={() => onLoadWorld(meta.id)}
                    onExport={() => onExportWorld(meta.id)}
                    onDuplicate={() => onDuplicateWorld(meta.id)}
                    onDelete={() => onDeleteWorld(meta.id)}
                    allowMutate
                  />
                ))}
              </div>
            )}
          </div>

          {/* Zone Drag & Drop dédiée */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverZone(true);
            }}
            onDragLeave={() => setDragOverZone(false)}
            onDrop={handleDropZone}
            className={`flex items-center justify-center rounded-xl border border-dashed px-4 py-3 text-xs transition ${
              dragOverZone
                ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                : 'border-slate-700/70 bg-slate-950/35 text-slate-400'
            }`}
          >
            <Upload className="mr-2 h-3.5 w-3.5 text-sky-400" />
            <span>
              Glisse-dépose un fichier <code className="text-slate-200">.bioforge.json</code> ici
              (ou n'importe où sur la fenêtre) pour l'importer.
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

interface WorldCardRowProps {
  meta: SavedWorldMeta;
  busy: boolean;
  isEditing: boolean;
  editingName: string;
  allowMutate: boolean;
  onChangeEditingName: (val: string) => void;
  onStartRename: () => void;
  onConfirmRename: () => void;
  onCancelRename: () => void;
  onLoad: () => void;
  onExport: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

function WorldCardRow({
  meta,
  busy,
  isEditing,
  editingName,
  allowMutate,
  onChangeEditingName,
  onStartRename,
  onConfirmRename,
  onCancelRename,
  onLoad,
  onExport,
  onDuplicate,
  onDelete,
}: WorldCardRowProps) {
  const seasonMeta = SEASON_METADATA[meta.season];
  const sizeLabel = MAP_SIZE_DIMENSIONS[meta.mapSize]?.label ?? meta.mapSize;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 transition hover:border-slate-700">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {meta.thumbnail ? (
          <img
            src={meta.thumbnail}
            alt={meta.name}
            className="h-14 w-24 shrink-0 rounded-lg border border-slate-800 object-cover"
          />
        ) : (
          <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 font-mono text-[10px] text-slate-500">
            Aperçu
          </div>
        )}

        <div className="min-w-0 flex-1">
          {isEditing ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={editingName}
                onChange={(e) => onChangeEditingName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onConfirmRename();
                  if (e.key === 'Escape') onCancelRename();
                }}
                autoFocus
                className="w-56 rounded-lg border border-sky-500 bg-slate-900 px-2 py-1 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={onConfirmRename}
                className="rounded-lg bg-emerald-500/20 p-1 text-emerald-300 hover:bg-emerald-500/35"
                title="Valider"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onCancelRename}
                className="rounded-lg bg-slate-800 p-1 text-slate-400 hover:text-white"
                title="Annuler"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-semibold text-white">{meta.name}</span>
              <span className="rounded-md bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                {meta.seed}
              </span>
              <span className="rounded-md bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-400">
                {sizeLabel}
              </span>
            </div>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-400">
            <span className={seasonMeta.colorClass}>
              {seasonMeta.label} · An {meta.year}
            </span>
            <span>Tick {meta.tick.toLocaleString('fr-FR')}</span>
            <span className="text-amber-300">{meta.creatureCount} créatures</span>
            <span className="text-violet-300">{meta.activeSpeciesCount} espèces</span>
            <span className="text-sky-300">Gen {meta.maxGeneration}</span>
            <span>{formatSavedDate(meta.savedAt)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={onLoad}
          className="flex items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-200 ring-1 ring-sky-500/40 transition hover:bg-sky-500/35 disabled:opacity-50"
          title="Charger ce monde (en pause)"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Charger</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={onExport}
          className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 transition hover:bg-slate-700 hover:text-white disabled:opacity-50"
          title="Exporter en .bioforge.json"
        >
          <Download className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={onDuplicate}
          className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 transition hover:bg-slate-700 hover:text-white disabled:opacity-50"
          title="Dupliquer dans la bibliothèque"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>

        {allowMutate && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={onStartRename}
              className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-slate-300 transition hover:bg-slate-700 hover:text-white disabled:opacity-50"
              title="Renommer"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              className="rounded-lg border border-slate-700 bg-slate-800/80 p-1.5 text-rose-300 transition hover:border-rose-500/50 hover:bg-rose-950/60 disabled:opacity-50"
              title="Supprimer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
