import React, { useState } from 'react';
import { predefinedTeacherSubjects, parseTeacherSubjects, splitTeacherSubjects, teacherSubjectMaxLength, uniqueSubjects } from '@/lib/teacherSubjects';
import { Teacher, ClassAssignment } from '@/types/admin';
import { Edit2, Trash2, Eye, Plus, Check, X, UserCheck, UserX, Clock } from 'lucide-react';

interface TeacherListProps {
  teachers: Teacher[];
  onEdit?: (teacher: Teacher) => void;
  onDelete?: (teacherId: string) => void;
  onView?: (teacher: Teacher) => void;
  onApprove?: (teacher: Teacher) => void;
  onSuspend?: (teacher: Teacher) => void;
  searchQuery?: string;
}

function getStatusBadge(status: Teacher['status']) {
  switch (status) {
    case 'active':
      return { label: 'Approuvé', className: 'bg-green-100 text-green-700', icon: <UserCheck size={12} /> };
    case 'pending':
      return { label: 'En attente', className: 'bg-amber-100 text-amber-700', icon: <Clock size={12} /> };
    case 'suspended':
      return { label: 'Suspendu', className: 'bg-red-100 text-red-700', icon: <UserX size={12} /> };
    case 'on_leave':
      return { label: 'En congé', className: 'bg-blue-100 text-blue-700', icon: <Clock size={12} /> };
    case 'inactive':
    default:
      return { label: 'Inactif', className: 'bg-gray-100 text-gray-700', icon: <X size={12} /> };
  }
}

export const TeacherList: React.FC<TeacherListProps> = ({
  teachers,
  onEdit,
  onDelete,
  onView,
  onApprove,
  onSuspend,
  searchQuery = '',
}) => {
  const filteredTeachers = teachers.filter(
    (t) =>
      t.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.lastName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (filteredTeachers.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 text-lg">Aucun enseignant trouvé</p>
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-2 sm:hidden" aria-label="Enseignants">
        {filteredTeachers.map((teacher) => {
          const badge = getStatusBadge(teacher.status);
          const subjects = uniqueSubjects(teacher.subjects.flatMap(splitTeacherSubjects));
          const name = [teacher.firstName, teacher.lastName].filter(Boolean).join(' ');
          return (
            <li key={teacher.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 break-words">
                  <p className="font-semibold text-slate-900">{name}</p>
                  {subjects.length > 0 && <p className="mt-1 text-xs text-slate-600">{subjects.join(' · ')}</p>}
                </div>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ${badge.className}`}>{badge.label}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
                {onView && <button type="button" onClick={() => onView(teacher)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 text-xs font-semibold text-blue-800"><Eye size={16} aria-hidden="true" /> Dossier</button>}
                {onEdit && <button type="button" onClick={() => onEdit(teacher)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 text-xs font-semibold text-amber-900"><Edit2 size={16} aria-hidden="true" /> Modifier</button>}
                {teacher.status === 'pending' && onApprove && <button type="button" onClick={() => onApprove(teacher)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-green-50 px-2.5 text-xs font-semibold text-green-800"><UserCheck size={16} aria-hidden="true" /> Approuver</button>}
                {teacher.status === 'active' && onSuspend && <button type="button" onClick={() => onSuspend(teacher)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-red-50 px-2.5 text-xs font-semibold text-red-800"><UserX size={16} aria-hidden="true" /> Suspendre</button>}
                {onDelete && <button type="button" onClick={() => onDelete(teacher.id)} aria-label={'Supprimer ' + name} className="ml-auto grid min-h-11 min-w-11 place-items-center rounded-lg bg-red-50 text-red-700"><Trash2 size={16} aria-hidden="true" /></button>}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="hidden max-w-full overflow-x-auto rounded-lg border border-gray-200 shadow-sm sm:block" role="region" aria-label="Tableau des enseignants" tabIndex={0}>
      <table className="w-full text-sm lg:text-base">
        <thead className="bg-gray-50 border-b border-gray-200">
          <tr>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700">Nom Complet</th>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700 hidden md:table-cell">Email</th>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700">Matières</th>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700 hidden sm:table-cell">Statut</th>
            <th className="px-3 lg:px-4 py-3 text-center text-xs lg:text-sm font-semibold text-gray-700">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {filteredTeachers.map((teacher) => {
            const badge = getStatusBadge(teacher.status);
            const subjects = uniqueSubjects(teacher.subjects.flatMap(splitTeacherSubjects));
            return (
              <tr key={teacher.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-3 lg:px-4 py-3 text-sm lg:text-base font-medium text-gray-900">
                  {teacher.firstName} {teacher.lastName}
                </td>
                <td className="px-3 lg:px-4 py-3 text-xs lg:text-sm text-gray-600 hidden md:table-cell">{teacher.email}</td>
                <td className="px-3 lg:px-4 py-3 text-xs lg:text-sm text-gray-600">
                  <div className="flex flex-wrap gap-1">
                    {subjects.slice(0, 2).map((subject, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded-full"
                      >
                        {subject}
                      </span>
                    ))}
                    {subjects.length > 2 && (
                      <span className="px-2 py-1 bg-gray-100 text-gray-700 text-xs rounded-full">
                        +{subjects.length - 2}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 lg:px-4 py-3 text-xs lg:text-sm hidden sm:table-cell">
                  <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold ${badge.className}`}>
                    {badge.icon}
                    {badge.label}
                  </span>
                </td>
                <td className="px-3 lg:px-4 py-3 text-sm">
                  <div className="flex items-center justify-center gap-1 lg:gap-2">
                    {onView && (
                      <button
                        onClick={() => onView(teacher)}
                        className="p-1 lg:p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Voir détails"
                      >
                        <Eye size={16} className="lg:w-[18px] lg:h-[18px]" />
                      </button>
                    )}
                    {teacher.status === 'pending' && onApprove && (
                      <button
                        onClick={() => onApprove(teacher)}
                        className="p-1 lg:p-1.5 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                        title="Approuver l'enseignant"
                      >
                        <UserCheck size={16} className="lg:w-[18px] lg:h-[18px]" />
                      </button>
                    )}
                    {teacher.status === 'active' && onSuspend && (
                      <button
                        onClick={() => onSuspend(teacher)}
                        className="p-1 lg:p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Suspendre l'enseignant"
                      >
                        <UserX size={16} className="lg:w-[18px] lg:h-[18px]" />
                      </button>
                    )}
                    {onEdit && (
                      <button
                        onClick={() => onEdit(teacher)}
                        className="p-1 lg:p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                        title="Modifier"
                      >
                        <Edit2 size={16} className="lg:w-[18px] lg:h-[18px]" />
                      </button>
                    )}
                    {onDelete && (
                      <button
                        onClick={() => onDelete(teacher.id)}
                        className="p-1 lg:p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Supprimer"
                      >
                        <Trash2 size={16} className="lg:w-[18px] lg:h-[18px]" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </>
  );
};

interface TeacherFormProps {
  teacher?: Teacher;
  knownSubjects?: string[];
  onSubmit?: (teacher: Teacher, issueCode?: boolean) => void | Promise<void>;
  onCancel?: () => void;
}

export const TeacherForm: React.FC<TeacherFormProps> = ({ teacher, knownSubjects = [], onSubmit, onCancel }) => {
  const [formData, setFormData] = useState<Partial<Teacher>>(
    teacher ? { ...teacher, subjects: uniqueSubjects(teacher.subjects.flatMap(splitTeacherSubjects)) } : {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      subjects: [],
      status: 'active',
    }
  );

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const [customSubject, setCustomSubject] = useState('');
  const [issueCode, setIssueCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [subjectError, setSubjectError] = useState('');
  const choices = uniqueSubjects([...predefinedTeacherSubjects, ...knownSubjects.flatMap(splitTeacherSubjects)]);
  const handleAddSubjects = (subject: string, clearDraft = false) => {
    if (!splitTeacherSubjects(subject).length) return;
    const values = parseTeacherSubjects([...(formData.subjects ?? []), subject]);
    if (!values) {
      setSubjectError('Utilisez des noms de 80 caractères maximum, dans la limite de 40 matières.');
      return;
    }
    setFormData((prev) => ({ ...prev, subjects: values }));
    setSubjectError(values.length === (formData.subjects?.length ?? 0) ? 'Ces matières sont déjà ajoutées.' : '');
    if (clearDraft) setCustomSubject('');
  };

  const handleRemoveSubject = (subject: string) => {
    setFormData((prev) => ({
      ...prev,
      subjects: (prev.subjects || []).filter((s) => s !== subject),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const subjects = parseTeacherSubjects([
      ...(formData.subjects ?? []),
      ...(splitTeacherSubjects(customSubject).length ? [customSubject] : []),
    ]);
    if (!subjects) {
      setSubjectError('Utilisez des noms de 80 caractères maximum, dans la limite de 40 matières.');
      return;
    }
    // Création (sans id) OU modification (avec id)
    if (onSubmit) {
      const teacherData: Teacher = {
        id: formData.id || `teacher-${Date.now()}`,
        firstName: formData.firstName || '',
        lastName: formData.lastName || '',
        email: formData.email || '',
        phone: formData.phone || '',
        subjects,
        classAssignments: formData.classAssignments || [],
        status: formData.status || 'pending',
        hireDate: formData.hireDate || new Date(),
        specializations: formData.specializations || [],
      };
      setSaving(true);
      try { await onSubmit(teacherData, issueCode); } finally { setSaving(false); }
    }
  };

  return (
    <form onSubmit={handleSubmit} className="min-w-0 space-y-5 rounded-xl border border-gray-200 bg-white p-3 sm:space-y-6 sm:p-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Prénom</label>
          <input
            type="text"
            name="firstName"
            value={formData.firstName || ''}
            onChange={handleChange}
            placeholder="Prénom de l'enseignant"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Nom</label>
          <input
            type="text"
            name="lastName"
            value={formData.lastName || ''}
            onChange={handleChange}
            placeholder="Nom de famille"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
          <input
            type="email"
            name="email"
            value={formData.email || ''}
            onChange={handleChange}
            placeholder="email@school.com"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Téléphone</label>
          <input
            type="tel"
            name="phone"
            value={formData.phone || ''}
            onChange={handleChange}
            placeholder="+228 90 00 00 00"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {teacher?.status === 'active' ? (
        <fieldset className="rounded-lg border border-blue-200 bg-blue-50 p-4">
          <legend className="px-2 text-sm font-semibold text-blue-950">Accès à l’espace enseignant</legend>
          <label className="flex items-start gap-2 text-sm text-slate-800">
            <input type="checkbox" className="mt-1" checked={issueCode} onChange={e => setIssueCode(e.target.checked)} />
            <span>Générer un code temporaire
              <span className="block text-xs text-slate-600">Pour une première connexion ou un remplacement du mot de passe. Remettez le code en privé ; aucun e-mail ni SMS n’est envoyé.</span>
            </span>
          </label>
        </fieldset>
      ) : !teacher ? (
        <p className="text-sm text-slate-600">Après la création, ouvrez la fiche pour générer le code de première connexion.</p>
      ) : null}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Matières enseignées</label>
        <div className="mb-3 flex min-w-0 flex-wrap gap-2">
          <select
            aria-label="Choisir une matière existante"
            value=""
            onChange={(e) => handleAddSubjects(e.target.value)}
            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Ajouter une matière</option>
            {choices.map((subject) => <option key={subject}>{subject}</option>)}
          </select>
        </div>
        <div className="mb-3 flex flex-wrap items-start gap-2">
          <label className="flex-1 min-w-48 text-sm font-medium text-gray-700">
            Nouvelles matières
            <input className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
              placeholder="Ex. Arabe, Éducation civique, Computer Science"
              aria-describedby="teacher-subject-hint"
              value={customSubject} maxLength={40 * (teacherSubjectMaxLength + 2)}
              onChange={(e) => { setCustomSubject(e.target.value); setSubjectError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); handleAddSubjects(customSubject, true); } }} />
            <span id="teacher-subject-hint" className="mt-1 block text-xs font-normal text-gray-600">Séparez les matières par des virgules.</span>
          </label>
          <button type="button" disabled={!splitTeacherSubjects(customSubject).length} onClick={() => handleAddSubjects(customSubject, true)}
            className="mt-6 rounded-lg bg-blue-100 px-4 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">Ajouter</button>
        </div>
        {subjectError && <p role="status" className="mb-2 text-sm text-amber-800">{subjectError}</p>}
        {formData.subjects && formData.subjects.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {formData.subjects.map((subject) => (
              <span
                key={subject}
                className="px-3 py-1 bg-blue-100 text-blue-700 text-sm rounded-full flex items-center gap-2"
              >
                {subject}
                <button
                  type="button"
                  onClick={() => handleRemoveSubject(subject)}
                  className="text-blue-700 hover:text-blue-900"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Statut</label>
        <select
          name="status"
          value={formData.status || 'active'}
          onChange={handleChange}
          className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="pending">En attente</option>
          <option value="active">Approuvé (Actif)</option>
          <option value="on_leave">En Congé</option>
          <option value="suspended">Suspendu</option>
          <option value="inactive">Inactif</option>
        </select>
      </div>

      <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 pt-4 sm:gap-3">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 px-4 py-2 sm:px-6 border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition-colors"
          >
            Annuler
          </button>
        )}
        <button
          type="submit" disabled={saving}
          className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Check size={18} />
          Enregistrer
        </button>
      </div>
    </form>
  );
};