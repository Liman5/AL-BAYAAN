'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Save, Upload, X } from 'lucide-react';
import {
  CARD_PHOTO_OUTPUT_PX,
  CARD_PHOTO_WINDOW,
  formatCardDate,
  type StaffCardPerson,
} from '@/lib/staffCards';
import StaffPhotoCropper from '@/components/staff-cards/staff-photo-cropper';

// ============================================================
// AL-BAYAAN — Formulaire de modification d'une carte d'identité
//
// Utilisé par l'administration (tous les champs) et par l'enseignant
// (ses propres informations). Les données importées restent donc
// entièrement corrigeables depuis l'interface.
// ============================================================

interface StaffCardEditorProps {
  person: StaffCardPerson;
  mode: 'admin' | 'teacher';
  onCancel: () => void;
  onSaved: (person: StaffCardPerson) => void;
}

interface FormState {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  profession: string;
  address: string;
  idNumber: string;
  role: string;
  photoUrl: string;
}

function toFormState(person: StaffCardPerson): FormState {
  return {
    firstName: person.firstName,
    lastName: person.lastName,
    email: person.email ?? '',
    phone: person.phone ?? '',
    dateOfBirth: person.dateOfBirth ?? '',
    gender: person.gender ?? '',
    profession: person.profession ?? '',
    address: person.address ?? '',
    idNumber: person.idNumber ?? '',
    role: person.role,
    photoUrl: person.photoUrl ?? '',
  };
}

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200';

const labelClass = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600';

export default function StaffCardEditor({ person, mode, onCancel, onSaved }: StaffCardEditorProps) {
  const [form, setForm] = useState<FormState>(() => toFormState(person));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cropUrlRef = useRef<string | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);

  const isAdmin = mode === 'admin';

  // Libère l'URL temporaire de l'image en cours de recadrage au démontage.
  useEffect(() => {
    return () => {
      if (cropUrlRef.current) URL.revokeObjectURL(cropUrlRef.current);
    };
  }, []);

  // Modale : bloque le défilement de la page derrière et ferme avec Échap.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !saving && !uploading && !cropSource) onCancel();
    }
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [saving, uploading, cropSource, onCancel]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  /** Ouvre le recadrage : la photo n'est envoyée qu'après validation du cadre. */
  const openCropper = (file: File) => {
    setError(null);
    setMessage(null);

    if (!file.type.startsWith('image/')) {
      setError('Le fichier doit être une image (JPEG, PNG ou WebP).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('Image trop lourde avant recadrage (15 Mo maximum).');
      return;
    }

    if (cropUrlRef.current) URL.revokeObjectURL(cropUrlRef.current);
    const url = URL.createObjectURL(file);
    cropUrlRef.current = url;
    setCropSource(url);
  };

  const closeCropper = () => {
    if (cropUrlRef.current) {
      URL.revokeObjectURL(cropUrlRef.current);
      cropUrlRef.current = null;
    }
    setCropSource(null);
  };

  const handleUpload = async (file: Blob) => {
    setUploading(true);
    setError(null);
    setMessage(null);
    try {
      const body = new FormData();
      body.append('file', file, `photo-carte-${Date.now()}.jpg`);
      if (isAdmin) body.append('profileId', person.profileId);

      const response = await fetch('/api/staff-cards/photo/upload', { method: 'POST', body });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || `Téléversement impossible (HTTP ${response.status}).`);
      }
      update('photoUrl', payload.url as string);
      setMessage('Photo téléversée. Enregistrez la carte pour l’appliquer.');
    } catch (err: any) {
      const detail = err?.message || 'Téléversement impossible.';
      setError(detail);
      throw err instanceof Error ? err : new Error(detail);
    } finally {
      setUploading(false);
    }
  };

  /** Appelé par le recadreur : envoie l'image recadrée puis ferme la modale. */
  const handleCropped = async (blob: Blob) => {
    await handleUpload(blob);
    closeCropper();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      const body: Record<string, unknown> = {
        firstName: form.firstName,
        lastName: form.lastName,
        phone: form.phone,
        dateOfBirth: form.dateOfBirth || null,
        gender: form.gender || null,
        profession: form.profession,
        address: form.address,
        photoUrl: form.photoUrl,
      };

      if (isAdmin) {
        body.profileId = person.profileId;
        body.idNumber = form.idNumber;
        body.role = form.role;
        body.email = form.email;
      }

      const endpoint = isAdmin ? '/api/admin/staff-cards' : '/api/teacher/id-card';
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        setError(payload?.message || 'Enregistrement impossible.');
        return;
      }

      setMessage(payload.message || 'Carte mise à jour.');
      if (payload.data?.person) onSaved(payload.data.person as StaffCardPerson);
    } catch (err: any) {
      setError(err?.message || 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-card-editor-title"
        onMouseDown={(event) => {
          // Un clic sur le fond (hors du formulaire) ferme la pop-up.
          if (event.target === event.currentTarget && !saving && !uploading && !cropSource) {
            onCancel();
          }
        }}
      >
        <form
          onSubmit={handleSubmit}
          className="max-h-[92vh] w-full max-w-3xl space-y-5 overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
        >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="staff-card-editor-title" className="text-base font-bold text-slate-900 sm:text-lg">
            Modifier la carte de {person.firstName} {person.lastName}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Toute modification est immédiatement répercutée sur la carte imprimée.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100"
          aria-label="Fermer"
        >
          <X size={18} />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="card-first-name">
            Prénom
          </label>
          <input
            id="card-first-name"
            className={inputClass}
            value={form.firstName}
            onChange={(event) => update('firstName', event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="card-last-name">
            Nom
          </label>
          <input
            id="card-last-name"
            className={inputClass}
            value={form.lastName}
            onChange={(event) => update('lastName', event.target.value)}
          />
        </div>

        <div>
          <label className={labelClass} htmlFor="card-dob">
            Date de naissance
          </label>
          <input
            id="card-dob"
            type="date"
            className={inputClass}
            value={form.dateOfBirth}
            onChange={(event) => update('dateOfBirth', event.target.value)}
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Imprimée au format {formatCardDate(form.dateOfBirth) || 'JJ/MM/AAAA'}.
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="card-gender">
            Sexe
          </label>
          <select
            id="card-gender"
            className={inputClass}
            value={form.gender}
            onChange={(event) => update('gender', event.target.value)}
          >
            <option value="">— Non renseigné —</option>
            <option value="M">Masculin (Male)</option>
            <option value="F">Féminin (Female)</option>
          </select>
        </div>

        <div>
          <label className={labelClass} htmlFor="card-profession">
            Profession
          </label>
          <input
            id="card-profession"
            className={inputClass}
            value={form.profession}
            onChange={(event) => update('profession', event.target.value)}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="card-phone">
            Téléphone
          </label>
          <input
            id="card-phone"
            className={inputClass}
            value={form.phone}
            onChange={(event) => update('phone', event.target.value)}
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Deux numéros possibles : séparez-les par « / » — le second s’imprime sous le premier.
          </p>
        </div>

        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="card-address">
            Adresse
          </label>
          <input
            id="card-address"
            className={inputClass}
            value={form.address}
            onChange={(event) => update('address', event.target.value)}
          />
        </div>

        {isAdmin && (
          <>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="card-email">
                E-mail du compte
              </label>
              <input
                id="card-email"
                type="email"
                className={inputClass}
                value={form.email}
                onChange={(event) => update('email', event.target.value)}
                placeholder="prenom.nom@albayan.edu"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Absent du fichier d’origine : une adresse provisoire est utilisée jusqu’à la mise à
                jour. L’e-mail n’est pas imprimé sur la carte.
              </p>
            </div>
            <div>
              <label className={labelClass} htmlFor="card-id-number">
                Numéro d’ID
              </label>
              <input
                id="card-id-number"
                className={inputClass}
                value={form.idNumber}
                onChange={(event) => update('idNumber', event.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="card-role">
                Rôle sur la carte
              </label>
              <select
                id="card-role"
                className={inputClass}
                value={form.role}
                onChange={(event) => update('role', event.target.value)}
              >
                <option value="teacher">Enseignant (fond recto_teacher)</option>
                <option value="headmaster">Directeur (fond recto_headmaster)</option>
              </select>
            </div>
          </>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {form.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={form.photoUrl}
                alt="Photo de la carte"
                className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-dashed border-slate-300 text-[10px] text-slate-400">
                Photo
              </div>
            )}
            <div>
              <p className="text-sm font-semibold text-slate-800">Photo de la carte</p>
              <p className="text-[11px] text-slate-500">
                JPEG, PNG ou WebP — recadrage au format portrait de la carte avant l’envoi.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) openCropper(file);
                event.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60"
            >
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {form.photoUrl ? 'Changer la photo' : 'Choisir une photo'}
            </button>
            {form.photoUrl && (
              <button
                type="button"
                onClick={() => update('photoUrl', '')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100"
              >
                Retirer
              </button>
            )}
          </div>
        </div>

        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-800">
          Avant l’envoi, la photo s’ouvre dans un cadre de recadrage au format exact de la carte
          ({CARD_PHOTO_OUTPUT_PX.width} × {CARD_PHOTO_OUTPUT_PX.height} px, fenêtre{' '}
          {CARD_PHOTO_WINDOW.width} × {CARD_PHOTO_WINDOW.height} % de la carte) : faites glisser
          l’image puis ajustez le zoom. La photo recadrée remplit alors le cadre vert sans
          déformation ni second rognage.
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {message}
        </p>
      )}

      <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          Fermer
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          Enregistrer
        </button>
      </div>
        </form>
      </div>

      {cropSource && (
        <StaffPhotoCropper
          imageSrc={cropSource}
          title={`${person.firstName} ${person.lastName}`.trim() || 'Photo de la carte'}
          onCancel={closeCropper}
          onConfirm={handleCropped}
        />
      )}
    </>
  );
}
