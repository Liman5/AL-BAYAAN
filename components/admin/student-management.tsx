import React, { useState } from 'react';
import { Student } from '@/types/admin';
import { Edit2, Trash2, Eye, Plus, X, Check } from 'lucide-react';

interface StudentListProps {
  students: Student[];
  onEdit?: (student: Student) => void;
  onDelete?: (studentId: string) => void;
  onView?: (student: Student) => void;
  classFilter?: string;
  searchQuery?: string;
}

export const StudentList: React.FC<StudentListProps> = ({
  students,
  onEdit,
  onDelete,
  onView,
  classFilter,
  searchQuery = '',
}) => {
  const query = searchQuery.trim().toLowerCase();
  const filteredStudents = students
    .filter((s) => !classFilter || s.classId === classFilter)
    .filter((s) => {
      if (!query) return true;
      // La recherche fonctionne en phonétique (latin) ET en arabe.
      const haystack = [
        s.firstName,
        s.lastName,
        s.firstNameAr,
        s.lastNameAr,
        `${s.firstNameAr || ''} ${s.lastNameAr || ''}`,
        `${s.lastNameAr || ''} ${s.firstNameAr || ''}`,
        s.matricule,
        s.className,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

  if (filteredStudents.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 text-lg">Aucun élève trouvé</p>
      </div>
    );
  }

  return (
    <>
      <ul className="space-y-2 sm:hidden" aria-label="Élèves">
        {filteredStudents.map((student) => (
          <li key={student.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 break-words">
                <p className="font-semibold text-slate-900">{student.firstName} {student.lastName}</p>
                {(student.firstNameAr || student.lastNameAr) && <p lang="ar" dir="rtl" className="text-arabic text-sm text-emerald-800">{student.firstNameAr} {student.lastNameAr}</p>}
                <p className="mt-1 text-xs text-slate-600">{[student.className, student.matricule].filter(Boolean).join(' · ')}</p>
                {student.notes && <p className="mt-1 text-xs text-amber-800">{student.notes}</p>}
              </div>
              <span className={student.status === 'active' ? 'rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-800' : 'rounded-full bg-slate-100 px-2 py-1 text-[11px] text-slate-700'}>{student.status === 'active' ? 'Actif' : 'Inactif'}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
              {onView && <button type="button" onClick={() => onView(student)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 text-xs font-semibold text-blue-800"><Eye size={16} aria-hidden="true" /> Dossier</button>}
              {onEdit && <button type="button" onClick={() => onEdit(student)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 text-xs font-semibold text-amber-900"><Edit2 size={16} aria-hidden="true" /> Modifier</button>}
              {onDelete && <button type="button" onClick={() => onDelete(student.id)} aria-label={'Supprimer ' + student.firstName + ' ' + student.lastName} className="ml-auto grid min-h-11 min-w-11 place-items-center rounded-lg bg-red-50 text-red-700"><Trash2 size={16} aria-hidden="true" /></button>}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden max-w-full overflow-x-auto rounded-lg border border-gray-200 shadow-sm sm:block" role="region" aria-label="Tableau des élèves" tabIndex={0}>
      <table className="w-full text-sm lg:text-base">
        <thead className="bg-gray-50 border-b border-gray-200">
          <tr>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700">Nom Complet</th>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700 hidden sm:table-cell">Matricule</th>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700 hidden lg:table-cell">Classe</th>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700 hidden md:table-cell">Email</th>
            <th className="px-3 lg:px-4 py-3 text-left text-xs lg:text-sm font-semibold text-gray-700">Statut</th>
            <th className="px-3 lg:px-4 py-3 text-center text-xs lg:text-sm font-semibold text-gray-700">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {filteredStudents.map((student) => (
            <tr key={student.id} className="hover:bg-gray-50 transition-colors">
              <td className="px-3 lg:px-4 py-3 text-sm lg:text-base font-medium text-gray-900">
                <div className="flex flex-col">
                  <span>
                    {student.firstName} {student.lastName}
                  </span>
                  {(student.firstNameAr || student.lastNameAr) && (
                    <span
                      className="text-arabic mt-0.5 text-sm font-normal text-emerald-800"
                      dir="rtl"
                      lang="ar"
                    >
                      {student.firstNameAr} {student.lastNameAr}
                    </span>
                  )}
                  {student.notes && (
                    <span className="mt-0.5 text-[11px] font-normal text-amber-700">
                      ⚠ {student.notes}
                    </span>
                  )}
                </div>
              </td>
              <td className="px-3 lg:px-4 py-3 text-xs lg:text-sm text-gray-600 hidden sm:table-cell">{student.matricule}</td>
              <td className="px-3 lg:px-4 py-3 text-xs lg:text-sm text-gray-600 hidden lg:table-cell">{student.className}</td>
              <td className="px-3 lg:px-4 py-3 text-xs lg:text-sm text-gray-600 hidden md:table-cell">{student.email || '-'}</td>
              <td className="px-3 lg:px-4 py-3 text-xs lg:text-sm">
                <span
                  className={`px-2 py-1 rounded-full text-xs font-semibold ${
                    student.status === 'active'
                      ? 'bg-green-100 text-green-700'
                      : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {student.status === 'active' ? 'Actif' : 'Inactif'}
                </span>
              </td>
              <td className="px-3 lg:px-4 py-3 text-sm">
                <div className="flex items-center justify-center gap-1 lg:gap-2">
                  {onView && (
                    <button
                      onClick={() => onView(student)}
                      className="p-1 lg:p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      title="Voir détails"
                    >
                      <Eye size={16} className="lg:w-[18px] lg:h-[18px]" />
                    </button>
                  )}
                  {onEdit && (
                    <button
                      onClick={() => onEdit(student)}
                      className="p-1 lg:p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                      title="Modifier"
                    >
                      <Edit2 size={16} className="lg:w-[18px] lg:h-[18px]" />
                    </button>
                  )}
                  {onDelete && (
                    <button
                      onClick={() => onDelete(student.id)}
                      className="p-1 lg:p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Supprimer"
                    >
                      <Trash2 size={16} className="lg:w-[18px] lg:h-[18px]" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
};

interface StudentFormProps {
  student?: Student;
  onSubmit?: (student: Student) => void;
  onCancel?: () => void;
  availableClasses?: Array<{ id: string; name: string }>;
}

export const StudentForm: React.FC<StudentFormProps> = ({
  student,
  onSubmit,
  onCancel,
  availableClasses = [],
}) => {
  const [formData, setFormData] = useState<Partial<Student>>(
    student || {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      parentName: '',
      parentPhone: '',
      parentEmail: '',
      matricule: '',
      classId: '',
      className: '',
      status: 'active',
      dateOfBirth: undefined,
      address: '',
    }
  );
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.firstName || !formData.lastName) {
      setFormError('Prénom et nom sont obligatoires.');
      return;
    }

    if (onSubmit) {
      if (student?.id) {
        // Mode édition : conserver l'id existant
        onSubmit({ ...formData, id: student.id } as Student);
      } else {
        // Mode ajout : sans id → l'API va le créer + générer le matricule
        onSubmit(formData as Student);
      }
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
            placeholder="Prénom de l'élève"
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

      {/* Noms en arabe (affichage de droite à gauche) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg bg-emerald-50/60 p-4 ring-1 ring-emerald-100">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Prénom (arabe)
          </label>
          <input
            type="text"
            name="firstNameAr"
            dir="rtl"
            lang="ar"
            value={formData.firstNameAr || ''}
            onChange={handleChange}
            placeholder="الاسم الشخصي"
            className="text-arabic min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Nom (arabe)</label>
          <input
            type="text"
            name="lastNameAr"
            dir="rtl"
            lang="ar"
            value={formData.lastNameAr || ''}
            onChange={handleChange}
            placeholder="اسم العائلة"
            className="text-arabic min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <p className="md:col-span-2 text-xs text-emerald-800">
          Les deux noms (phonétique et arabe) sont utilisés par la recherche. Laissez vide pour un
          élève sans nom arabe.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
          <input
            type="email"
            name="email"
            value={formData.email || ''}
            onChange={handleChange}
            placeholder="email@example.com"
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
            placeholder="+213 555 123 456"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Classe</label>
          <select
            name="classId"
            value={formData.classId || ''}
            onChange={handleChange}
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Sélectionner une classe</option>
            {availableClasses.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Matricule</label>
          <input
            type="text"
            name="matricule"
            value={formData.matricule || ''}
            onChange={handleChange}
            placeholder="ALB-2024-001"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Nom du parent</label>
          <input
            type="text"
            name="parentName"
            value={formData.parentName || ''}
            onChange={handleChange}
            placeholder="Nom du parent/tuteur"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Téléphone parent</label>
          <input
            type="tel"
            name="parentPhone"
            value={formData.parentPhone || ''}
            onChange={handleChange}
            placeholder="+213 555 111 111"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">Email parent</label>
          <input
            type="email"
            name="parentEmail"
            value={formData.parentEmail || ''}
            onChange={handleChange}
            placeholder="parent@example.com"
            className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Notes / remarque d'import */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Notes (remarque d’import, corrections à faire…)
        </label>
        <textarea
          name="notes"
          rows={2}
          value={formData.notes || ''}
          onChange={(event) =>
            setFormData((prev) => ({ ...prev, notes: event.target.value }))
          }
          placeholder="Ex. : à vérifier — présent uniquement sur la liste de septembre"
          className="min-h-11 w-full min-w-0 px-3 py-2 border border-gray-300 sm:px-4 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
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
          type="submit"
          className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Check size={18} />
          Enregistrer
        </button>
      </div>
    </form>
  );
};
