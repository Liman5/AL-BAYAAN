'use client';

import { useRef, useState } from 'react';
import { Loader2, RefreshCw, Save, Upload, X } from 'lucide-react';
import {
  DEFAULT_PHOTO_BOX,
  formatCardDate,
  type PhotoBox,
  type StaffCardPerson,
} from '@/lib/staffCards';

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
  photoBox: PhotoBox;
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
    photoBox: person.photoBox ?? DEFAULT_PHOTO_BOX,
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

  const isAdmin = mode === 'admin';

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const updateBox = (index: number, value: string) => {
    const next = [...form.photoBox] as PhotoBox;
    next[index] = Number(value);
    update('photoBox', next);
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.append('file', file);
      if (isAdmin) body.append('profileId', person.profileId);

      const response = await fetch('/api/staff-cards/photo/upload', { method: 'POST', body });
      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        setError(payload?.message || 'Téléversement impossible.');
        return;
      }
      update('photoUrl', payload.url);
    } catch (err: any) {
      setError(err?.message || 'Téléversement impossible.');
    } finally {
      setUploading(false);
    }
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
        photoBox: form.photoBox.every((value) => Number.isFinite(value)) ? form.photoBox : null,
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
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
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
              <p className="text-[11px] text-slate-500">JPEG, PNG ou WebP — 6 Mo maximum.</p>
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
                if (file) void handleUpload(file);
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
              Changer la photo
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

        <div className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Cadre de la photo (points du design d’origine)
            </p>
            <button
              type="button"
              onClick={() => update('photoBox', DEFAULT_PHOTO_BOX)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
            >
              <RefreshCw size={12} />
              Cadre par défaut
            </button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['X', 'Y', 'Largeur', 'Hauteur'] as const).map((label, index) => (
              <label key={label} className="text-[11px] font-medium text-slate-500">
                {label}
                <input
                  type="number"
                  step="0.1"
                  className={`${inputClass} mt-1`}
                  value={Number.isFinite(form.photoBox[index]) ? form.photoBox[index] : 0}
                  onChange={(event) => updateBox(index, event.target.value)}
                />
              </label>
            ))}
          </div>
        </div>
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
  );
}
