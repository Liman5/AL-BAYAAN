'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  Plus,
  Menu,
} from 'lucide-react';
import AdminSidebar, { type AdminPage } from '@/components/admin/admin-sidebar';
import AdminDashboardView from '@/components/admin/admin-dashboard';
import { AdminSearchBar } from '@/components/admin/admin-layout';
import { getSessionHeaders } from '@/services/auth.service';
import type { ClassFormValues } from '@/components/admin/class-form';
import DailyPresencePanel from '@/components/admin/daily-presence';
import AcademicYearSelector from '@/components/ui/academic-year-selector';
import WorkspaceThemePicker from '@/components/ui/workspace-theme-picker';
import WorkspaceAndroidInstallPrompt from '@/components/shared/workspace-android-install';
import { getCurrentAcademicYear } from '@/lib/schoolData';
import { fetchAdminStudents, fetchAdminTeachers, fetchAdminClasses } from '@/services/db.service';
import { Student, Teacher, Class, StudentGradeReport } from '@/types/admin';

function LoadingModule() {
  return <p role="status" className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Chargement de la section…</p>;
}

const StudentList = dynamic(() => import('@/components/admin/student-management').then(module => module.StudentList), { loading: LoadingModule });
const StudentForm = dynamic(() => import('@/components/admin/student-management').then(module => module.StudentForm), { loading: LoadingModule });
const TeacherList = dynamic(() => import('@/components/admin/teacher-management').then(module => module.TeacherList), { loading: LoadingModule });
const TeacherForm = dynamic(() => import('@/components/admin/teacher-management').then(module => module.TeacherForm), { loading: LoadingModule });
const ClassList = dynamic(() => import('@/components/admin/class-management').then(module => module.ClassList), { loading: LoadingModule });
const ClassDetail = dynamic(() => import('@/components/admin/class-management').then(module => module.ClassDetail), { loading: LoadingModule });
const PassageAnneeModule = dynamic(() => import('@/components/admin/passage-annee'), { loading: LoadingModule });
const ClassForm = dynamic(() => import('@/components/admin/class-form'), { loading: LoadingModule });
const BulletinsModule = dynamic(() => import('@/components/admin/bulletins-module'), { loading: LoadingModule });
const StudentDossier = dynamic(() => import('@/components/admin/student-dossier'), { loading: LoadingModule });
const PaymentsModule = dynamic(() => import('@/components/admin/payments-module'), { loading: LoadingModule });
const SiteImagesManager = dynamic(() => import('@/components/admin/site-images-manager'), { loading: LoadingModule });
const AcademicYearsManager = dynamic(() => import('@/components/admin/academic-years-manager'), { loading: LoadingModule });
const BadgesModule = dynamic(() => import('@/components/admin/badges-module'), { loading: LoadingModule });
const StaffBadgesModule = dynamic(() => import('@/components/admin/staff-badges-module'), { loading: LoadingModule });
const StaffIdCardsModule = dynamic(() => import('@/components/admin/staff-id-cards-module'), { loading: LoadingModule });
const SectionsModule = dynamic(() => import('@/components/admin/sections-module'), { loading: LoadingModule });
const TeacherDossier = dynamic(() => import('@/components/admin/teacher-dossier'), { loading: LoadingModule });
const TeacherAttendancePanel = dynamic(() => import('@/components/shared/teacher-attendance-panel'), { loading: LoadingModule });
const TerminalsModule = dynamic(() => import('@/components/admin/terminals-module'), { loading: LoadingModule });
const ScannerSettingsPanel = dynamic(() => import('@/components/admin/scanner-settings-panel'), { loading: LoadingModule });

export default function AdminDashboard() {
  // Lire le paramètre ?page= de l'URL pour ouvrir directement le bon module
  const router = useRouter();
  const [currentPage, setCurrentPage] = useState<AdminPage>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  const navigateToPage = (page: AdminPage) => {
    setCurrentPage(page);
    setSidebarOpen(false);
    const target = page === 'dashboard' ? '/admin' : `/admin?page=${page}`;
    router.replace(target, { scroll: false });
    if (window.matchMedia('(max-width: 1023px)').matches) window.scrollTo({ top: 0, behavior: 'instant' });
  };

  // Lire l'URL sans useSearchParams : la page reste prérendue avec son contenu.
  useEffect(() => {
    const applyPageFromUrl = () => {
      const requestedPage = new URLSearchParams(window.location.search).get(
        'page'
      ) as AdminPage | null;

      if (
        requestedPage &&
        [
          'dashboard',
          'students',
          'teachers',
          'classes',
          'sections',
          'reports',
          'payments',
          'passages',
          'images',
          'academic-years',
          'badges',
          'badges-staff',
          'id-cards',
          'terminals',
          'attendance-control',
        ].includes(requestedPage)
      ) {
        setCurrentPage(requestedPage);
      } else {
        setCurrentPage('dashboard');
      }
    };

    applyPageFromUrl();
    window.addEventListener('popstate', applyPageFromUrl);
    return () => window.removeEventListener('popstate', applyPageFromUrl);
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('');

  // States pour les formulaires
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | undefined>();
  const [showTeacherForm, setShowTeacherForm] = useState(false);
  const [teacherCode, setTeacherCode] = useState<string | null>(null);
  const [selectedTeacher, setSelectedTeacher] = useState<Teacher | undefined>();
  const [teacherDossierId, setTeacherDossierId] = useState<string | null>(null);
  const [selectedClass, setSelectedClass] = useState<Class | undefined>();
  const [dossierStudent, setDossierStudent] = useState<Student | null>(null);
  const [showClassForm, setShowClassForm] = useState(false);
  const [classSaving, setClassSaving] = useState(false);
  const [classMessage, setClassMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Données chargées depuis Supabase uniquement (aucun mock)
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [reports] = useState<StudentGradeReport[]>([]);
  // Données brutes de la DB (avec relations) pour le module Classes
  const [rawStudents, setRawStudents] = useState<any[]>([]);
  const [rawTeachers, setRawTeachers] = useState<any[]>([]);
  const [rawClasses, setRawClasses] = useState<any[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  // Charger les enseignants depuis la base (fonction réutilisable)
  async function loadTeachersFromDb() {
    const dbTeachers = await fetchAdminTeachers();
    setRawTeachers(dbTeachers);
    if (dbTeachers.length > 0) {
      setTeachers(
        dbTeachers.map((t: any) => {
          // 1. Si le compte utilisateur est suspendu → statut "suspended"
          // 2. Sinon si le profil est en attente → statut "pending"
          // 3. Sinon → statut du profil (active / on_leave / inactive)
          let status: Teacher['status'] = 'inactive';
          if (t.users?.status === 'suspended') status = 'suspended';
          else if (t.status === 'pending') status = 'pending';
          else if (t.status === 'active') status = 'active';
          else if (t.status === 'on_leave') status = 'on_leave';
          else status = 'inactive';

          return {
            id: t.id,
            firstName: t.users?.first_name || '',
            lastName: t.users?.last_name || '',
            email: t.loginContact ? t.loginContact.email || '' : (t.users?.email?.endsWith('.local') ? '' : t.users?.email || ''),
            phone: t.loginContact ? t.loginContact.phone || '' : t.users?.phone || '',
            subjects: Array.isArray(t.subjects) ? t.subjects : [],
            classAssignments: [],
            status,
            hireDate: new Date(t.hire_date),
            specializations: Array.isArray(t.specializations) ? t.specializations : [],
          };
        })
      );
    }
  }

  // Charger les données Supabase au montage
  useEffect(() => {
    let active = true;
    async function loadStudents() {
      // Élèves depuis la base
      const dbStudents = await fetchAdminStudents();
      if (!active) return;
      setRawStudents(dbStudents);
      if (dbStudents.length > 0) {
        setStudents(
          dbStudents.map((s: any) => {
            const enrollment = s.student_enrollments?.[0];
            return {
              id: s.id,
              firstName: s.users?.first_name || '',
              lastName: s.users?.last_name || '',
              firstNameAr: s.users?.first_name_ar || '',
              lastNameAr: s.users?.last_name_ar || '',
              notes: s.notes || '',
              listNumber: s.list_number ?? null,
              email: s.users?.email || '',
              phone: s.users?.phone || '',
              matricule: s.matricule || '',
              classId: enrollment?.class_id || '',
              className: enrollment?.classes?.name || '',
              status: (['active', 'transferred', 'graduated', 'inactive', 'pending'].includes(
                s.status
              )
                ? s.status
                : 'inactive') as Student['status'],
              dateOfBirth: s.date_of_birth ? new Date(s.date_of_birth) : undefined,
              registrationDate: new Date(s.registration_date),
              address: s.address || '',
              parentName: s.parents?.full_name || '',
              parentPhone: s.parents?.phone || '',
              parentEmail: s.parents?.email || '',
            };
          })
        );
      }

    }

    async function loadClasses() {
      const dbClasses = await fetchAdminClasses();
      if (!active) return;
      setRawClasses(dbClasses);
      if (dbClasses.length > 0) {
        setClasses(
          dbClasses.map((c: any) => ({
            id: c.id,
            name: c.name,
            level: c.level,
            academicYear: c.academic_years?.name || '',
            academic_year_id: c.academic_year_id,
            room_number: c.room_number,
            description: c.description,
            classTeacherId: c.class_teacher_id || undefined,
            totalStudents: c.student_enrollments?.length || 0,
            createdAt: new Date(c.created_at || Date.now()),
            updatedAt: new Date(c.updated_at || Date.now()),
            class_assignments: c.class_assignments || [],
            student_enrollments: c.student_enrollments || [],
            teacher_profiles: c.teacher_profiles,
          }))
        );
      }
    }

    void loadStudents();
    void loadClasses();
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  // Recharger la liste après modification ou à l'ouverture d'Enseignants.
  const lastTeacherRefresh = useRef<number | null>(null);
  const teachersPage = currentPage === 'teachers';
  useEffect(() => {
    const firstLoad = lastTeacherRefresh.current === null;
    const directTeachersPage = firstLoad && new URLSearchParams(window.location.search).get('page') === 'teachers';
    if (!teachersPage && (directTeachersPage || lastTeacherRefresh.current === refreshKey)) return;
    lastTeacherRefresh.current = refreshKey;
    void loadTeachersFromDb().catch((e) => console.error('Erreur rechargement enseignants:', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, teachersPage]);

  // Synchroniser la classe sélectionnée avec les données actualisées
  useEffect(() => {
    if (selectedClass) {
      const updated = classes.find((c) => c.id === selectedClass.id);
      if (updated) {
        setSelectedClass(updated);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes]);

  // Calcul des statistiques
  const stats = useMemo(
    () => ({
      totalStudents: students.length,
      totalTeachers: teachers.length,
      totalClasses: classes.length,
      totalSubjects: new Set(teachers.flatMap((t) => t.subjects)).size,
      activeStudents: students.filter((s) => s.status === 'active').length,
      activeTeachers: teachers.filter((t) => t.status === 'active').length,
    }),
    [students, teachers, classes]
  );

  // Handlers pour les élèves
  const handleAddStudent = () => {
    setSelectedStudent(undefined);
    setShowStudentForm(true);
  };

  const handleEditStudent = (student: Student) => {
    setSelectedStudent(student);
    setShowStudentForm(true);
  };

  const handleSubmitStudent = async (student: Student) => {
    try {
      const { createStudent, updateStudent } = await import('@/services/db.service');

      if (selectedStudent?.id) {
        // Mode édition : appeler l'API PATCH
        const result = await updateStudent(selectedStudent.id, {
          firstName: student.firstName,
          lastName: student.lastName,
          firstNameAr: student.firstNameAr || '',
          lastNameAr: student.lastNameAr || '',
          notes: student.notes || '',
          email: student.email || '',
          phone: student.phone || '',
          classId: student.classId || '',
          parentName: student.parentName || '',
          parentPhone: student.parentPhone || '',
          parentEmail: student.parentEmail || '',
          dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().split('T')[0] : undefined,
          address: student.address || '',
          status: student.status,
        });

        if (result.success) {
          // Mettre à jour localement + rafraîchir
          setStudents(students.map((s) => (s.id === selectedStudent.id ? { ...student, id: selectedStudent.id } : s)));
          setRefreshKey((k) => k + 1);
          setShowStudentForm(false);
          alert(`✅ Informations de l'élève ${student.firstName} ${student.lastName} modifiées avec succès !`);
        } else {
          alert(result.message || "Erreur lors de la modification de l'élève.");
        }
      } else {
        // Mode ajout : l'API génère le matricule automatiquement
        const result = await createStudent({
          firstName: student.firstName,
          lastName: student.lastName,
          email: student.email || undefined,
          phone: student.phone || undefined,
          classId: student.classId || undefined,
          parentName: student.parentName || undefined,
          parentPhone: student.parentPhone || undefined,
          parentEmail: student.parentEmail || undefined,
          address: student.address || undefined,
          status: student.status || 'active',
        });

        if (result.success) {
          const matricule = result.data?.matricule || '';
          // Ajouter à la liste locale avec le matricule généré
          setStudents([
            ...students,
            {
              ...student,
              id: result.data?.id || `student-${Date.now()}`,
              matricule,
            },
          ]);
          setRefreshKey((k) => k + 1);
          setShowStudentForm(false);
          alert(`Élève créé avec succès ! Matricule : ${matricule}`);
        } else {
          alert(result.message || "Erreur lors de l'ajout de l'élève.");
        }
      }
    } catch (e: any) {
      alert(e?.message || 'Erreur inattendue.');
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    const target = students.find((s) => s.id === studentId);
    const label = target ? `${target.firstName} ${target.lastName}`.trim() : 'cet élève';

    if (
      !confirm(
        `SUPPRIMER DÉFINITIVEMENT ${label} ?\n\n` +
          'Le profil, le compte, le QR ainsi que ses inscriptions, notes et présences ' +
          'seront supprimés. Action réservée au super administrateur.',
      )
    ) {
      return;
    }

    try {
      const response = await fetch('/api/admin/student-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, action: 'delete' }),
      });
      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        alert(payload?.message || 'Suppression impossible.');
        return;
      }

      setStudents((current) => current.filter((s) => s.id !== studentId));
      setRefreshKey((key) => key + 1);
      alert(payload.message || 'Élève supprimé.');
    } catch (error: any) {
      alert(error?.message || 'Suppression impossible.');
    }
  };

  // Handlers pour les enseignants
  const handleAddTeacher = () => {
    setSelectedTeacher(undefined);
    setShowTeacherForm(true);
  };

  const handleEditTeacher = (teacher: Teacher) => {
    setSelectedTeacher(teacher);
    setShowTeacherForm(true);
  };

  const handleSubmitTeacher = async (teacher: Teacher, issueCode = false) => {
    if (selectedTeacher) {
      // Les informations de carte (date de naissance, profession, photo…)
      // se modifient dans le module « Cartes d'identité ».
      try {
        const headers = { 'Content-Type': 'application/json', ...await getSessionHeaders() };
        if (issueCode || teacher.email.trim() !== selectedTeacher.email.trim() || (teacher.phone ?? '').trim() !== (selectedTeacher.phone ?? '').trim()) {
          const login = await fetch('/api/admin/teachers/login', { method: 'PATCH', headers,
            body: JSON.stringify({ profileId: teacher.id, email: teacher.email, phone: teacher.phone, issueCode }) });
          const result = await login.json();
          if (!login.ok || !result.success) throw new Error(result.message || 'Identifiants non enregistrés.');
          if (result.temporaryCode) setTeacherCode(result.temporaryCode);
        }
        const response = await fetch('/api/admin/teachers/subjects', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...await getSessionHeaders() },
          body: JSON.stringify({ profileId: teacher.id, subjects: teacher.subjects }),
        });
        const payload = await response.json();
        if (!response.ok || !payload.success) throw new Error(payload.message || 'Enregistrement impossible.');
        await loadTeachersFromDb();
        setShowTeacherForm(false);
      } catch (error) {
        alert(error instanceof Error ? error.message : 'Enregistrement impossible.');
      }
      return;
    }

    // Création réelle : la carte d'identité est générée automatiquement
    // (numéro d'ID ALBYN/TCHR/… attribué côté serveur).
    try {
      const response = await fetch('/api/admin/staff-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await getSessionHeaders() },
        body: JSON.stringify({
          firstName: teacher.firstName,
          lastName: teacher.lastName,
          email: teacher.email || undefined,
          phone: teacher.phone || undefined,
          status: teacher.status,
          subjects: teacher.subjects,
        }),
      });
      const payload = await response.json();

      if (!response.ok || !payload?.success) {
        alert(payload?.message || "Création de l'enseignant impossible.");
        return;
      }

      setShowTeacherForm(false);
      await loadTeachersFromDb();
      setRefreshKey((key) => key + 1);
      alert(
        payload.message ||
          "Enseignant créé. Sa carte d'identité est disponible dans le module Cartes d'identité.",
      );
    } catch (error: any) {
      alert(error?.message || "Création de l'enseignant impossible.");
    }
  };

  const handleDeleteTeacher = (teacherId: string) => {
    if (confirm('Êtes-vous sûr de vouloir supprimer cet enseignant?')) {
      setTeachers(teachers.filter((t) => t.id !== teacherId));
    }
  };

  const handleApproveTeacher = async (teacher: Teacher) => {
    if (!confirm(`Approuver l'enseignant ${teacher.firstName} ${teacher.lastName}?`)) return;
    try {
      const res = await fetch('/api/auth/approve-teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await getSessionHeaders() },
        body: JSON.stringify({ teacherId: teacher.id }),
      });
      const result = await res.json();
      if (result.success) {
        // Mettre à jour localement le statut
        setTeachers(teachers.map((t) => (t.id === teacher.id ? { ...t, status: 'active' } : t)));
      } else {
        alert(result.message || 'Erreur lors de l\'approbation.');
      }
    } catch {
      alert('Impossible de contacter le serveur.');
    }
  };

  const handleSuspendTeacher = async (teacher: Teacher) => {
    if (!confirm(`Suspendre l'enseignant ${teacher.firstName} ${teacher.lastName}?`)) return;
    try {
      const res = await fetch('/api/auth/suspend-teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await getSessionHeaders() },
        body: JSON.stringify({ teacherId: teacher.id }),
      });
      const result = await res.json();
      if (result.success) {
        // Mettre à jour localement le statut
        setTeachers(teachers.map((t) => (t.id === teacher.id ? { ...t, status: 'suspended' } : t)));
      } else {
        alert(result.message || 'Erreur lors de la suspension.');
      }
    } catch {
      alert('Impossible de contacter le serveur.');
    }
  };

  // Création d'une classe
  const handleSubmitClass = async (values: ClassFormValues) => {
    setClassSaving(true);
    setClassMessage(null);

    try {
      const response = await fetch('/api/admin/classes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Création de la classe impossible.');
      }

      setShowClassForm(false);
      setClassMessage({
        type: 'success',
        text: `Classe ${result.data?.name || values.name} créée${
          result.data?.academic_years?.name ? ` pour l’année ${result.data.academic_years.name}` : ''
        }.`,
      });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setClassMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Création de la classe impossible.',
      });
    } finally {
      setClassSaving(false);
    }
  };

  const pageTitles: Record<AdminPage, string> = {
    dashboard: 'Tableau de bord',
    students: 'Élèves',
    teachers: 'Enseignants',
    classes: 'Classes',
    sections: 'Sections',
    reports: 'Bulletins',
    payments: 'Paiements',
    passages: 'Passages d\'années',
    images: 'Images du site',
    'academic-years': 'Années scolaires',
    badges: 'Badges QR & présence',
    'badges-staff': 'Badges du personnel',
    'id-cards': 'Cartes d’identité',
    'attendance-control': 'Centre de contrôle de présence',
    terminals: 'Terminaux & paramètres scanner',
  };

  // Conversions pour les modules
  const studentNames = students.map((s) => ({
    id: s.id,
    name: `${s.firstName} ${s.lastName}`,
    matricule: s.matricule,
    className: s.className,
  }));
  const teacherNames = teachers.map((t) => ({
    id: t.id,
    name: `${t.firstName} ${t.lastName}`,
  }));

  return (
    <div className="flex min-h-screen bg-slate-100">
      <AdminSidebar
        currentPage={currentPage}
        onNavigate={navigateToPage}
        isOpen={sidebarOpen}
        onClose={closeSidebar}
        badges={{
          students: stats.activeStudents,
          teachers: stats.activeTeachers,
          classes: stats.totalClasses,
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col" inert={sidebarOpen}>
        <main className="min-w-0 flex-1">
          <div className="mx-auto w-full min-w-0 max-w-[1500px] px-3 pb-4 sm:px-6 lg:px-8 lg:py-8">
            {/* Header */}
            <div className="sticky top-0 z-30 -mx-3 mb-3 flex items-center justify-between gap-1.5 border-b border-slate-200 bg-slate-100 px-3 py-1 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:mb-6 lg:gap-3 lg:border-0 lg:bg-transparent lg:p-0">
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-emerald-950 shadow-sm transition-colors hover:bg-slate-50 lg:hidden"
                  aria-label="Ouvrir le menu"
                  aria-controls="admin-navigation"
                  aria-expanded={sidebarOpen}
                >
                  <Menu size={20} />
                </button>
                <div className="min-w-0">
                  <p className="hidden text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700/70 sm:block">
                    Espace administration
                  </p>
                  <h1 className="truncate text-sm font-bold leading-tight text-slate-900 sm:text-2xl" title={pageTitles[currentPage]}>
                    {pageTitles[currentPage]}
                  </h1>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 [&_select]:min-h-11">
                <AcademicYearSelector compact canActivate />
                <WorkspaceThemePicker />
              </div>
            </div>

            <WorkspaceAndroidInstallPrompt className="mb-4 sm:mb-6" />

            {/* Page Dashboard */}
            {currentPage === 'dashboard' && (
              <div className="space-y-4 sm:space-y-6">
                <AdminDashboardView
                  stats={stats}
                  teachers={teachers}
                  classes={classes}
                  rawStudents={rawStudents}
                  onNavigate={navigateToPage}
                  onAddStudent={handleAddStudent}
                  onAddTeacher={handleAddTeacher}
                />
                <DailyPresencePanel />
              </div>
            )}

          {/* Page Élèves */}
          {currentPage === 'students' && (
            <div className="space-y-4 sm:space-y-6">
              <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch sm:items-center justify-between">
                <div className="flex-1">
                  <AdminSearchBar
                    placeholder="Rechercher élève..."
                    value={searchQuery}
                    onSearch={setSearchQuery}
                  />
                </div>
                <button
                  onClick={handleAddStudent}
                  className="flex min-h-11 items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors text-sm whitespace-nowrap"
                >
                  <Plus size={20} />
                  <span className="inline">Ajouter un élève</span>
                </button>
              </div>

              <select
                value={classFilter}
                aria-label="Filtrer par classe"
                onChange={(e) => setClassFilter(e.target.value)}
                className="min-h-11 w-full sm:w-auto px-4 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              >
                <option value="">Toutes les classes</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>

              {dossierStudent ? (
                <StudentDossier
                  student={{
                    id: dossierStudent.id,
                    firstName: dossierStudent.firstName,
                    lastName: dossierStudent.lastName,
                    matricule: dossierStudent.matricule,
                    className: dossierStudent.className,
                    classId: dossierStudent.classId,
                    status: dossierStudent.status,
                    email: dossierStudent.email,
                    phone: dossierStudent.phone,
                    parentName: dossierStudent.parentName,
                    parentPhone: dossierStudent.parentPhone,
                    parentEmail: dossierStudent.parentEmail,
                    registrationDate: dossierStudent.registrationDate,
                    dateOfBirth: dossierStudent.dateOfBirth,
                    address: dossierStudent.address,
                    academicYear: getCurrentAcademicYear(),
                  }}
                  onBack={() => setDossierStudent(null)}
                />
              ) : showStudentForm ? (
                <StudentForm
                  student={selectedStudent}
                  onSubmit={handleSubmitStudent}
                  onCancel={() => setShowStudentForm(false)}
                  availableClasses={classes.map((c) => ({ id: c.id, name: c.name }))}
                />
              ) : (
                <StudentList
                  students={students}
                  onEdit={handleEditStudent}
                  onDelete={handleDeleteStudent}
                  onView={(student) => setDossierStudent(student)}
                  classFilter={classFilter}
                  searchQuery={searchQuery}
                />
              )}
            </div>
          )}

          {/* Page Enseignants */}
          {currentPage === 'teachers' && (
            <div className="space-y-4 sm:space-y-6">
              <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch sm:items-center justify-between">
                <div className="flex-1">
                  <AdminSearchBar
                    placeholder="Rechercher enseignant..."
                    value={searchQuery}
                    onSearch={setSearchQuery}
                  />
                </div>
                <button
                  onClick={handleAddTeacher}
                  className="flex min-h-11 items-center justify-center gap-2 px-4 py-2 bg-green-600 text-white font-medium rounded-lg hover:bg-green-700 transition-colors text-sm whitespace-nowrap"
                >
                  <Plus size={20} />
                  <span className="inline">Ajouter un enseignant</span>
                </button>
              </div>

              {teacherCode && (
                <section className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Code temporaire enseignant">
                  <p className="font-semibold text-amber-950">Code temporaire enseignant</p>
                  <p className="text-sm text-slate-700">Remettez-le en privé à l’enseignant. Il est valable 48 heures et n’est affiché qu’ici.</p>
                  <output className="my-3 block select-all break-all font-mono text-2xl font-bold tracking-widest text-slate-900 sm:text-3xl">{teacherCode}</output>
                  <button type="button" className="mr-4 text-sm font-semibold underline" onClick={() => navigator.clipboard.writeText(teacherCode).catch(() => undefined)}>Copier</button>
                  <button type="button" className="text-sm font-semibold underline" onClick={() => setTeacherCode(null)}>Masquer</button>
                </section>
              )}
              {teacherDossierId ? (
                <TeacherDossier
                  profileId={teacherDossierId}
                  onBack={() => setTeacherDossierId(null)}
                  onRefresh={() => setRefreshKey((key) => key + 1)}
                />
              ) : showTeacherForm ? (
                <TeacherForm
                  knownSubjects={teachers.flatMap((teacher) => teacher.subjects)}
                  teacher={selectedTeacher}
                  onSubmit={handleSubmitTeacher}
                  onCancel={() => setShowTeacherForm(false)}
                />
              ) : (
                <TeacherList
                  teachers={teachers}
                  onEdit={handleEditTeacher}
                  onDelete={handleDeleteTeacher}
                  onView={(teacher) => setTeacherDossierId(teacher.id)}
                  onApprove={handleApproveTeacher}
                  onSuspend={handleSuspendTeacher}
                  searchQuery={searchQuery}
                />
              )}
            </div>
          )}

          {/* Page Sections (anglais, arabe, français, coran) */}
          {currentPage === 'sections' && <SectionsModule />}

          {/* Page Classes */}
          {currentPage === 'classes' && (
            <div className="space-y-4 sm:space-y-6">
              {selectedClass ? (
                <ClassDetail
                  classItem={selectedClass}
                  studentCount={students.filter((s) => s.classId === selectedClass.id).length}
                  teacherCount={teachers.filter((t) =>
                    t.classAssignments.some((ca) => ca.classId === selectedClass.id)
                  ).length}
                  onBack={() => {
                    setSelectedClass(undefined);
                    setRefreshKey((k) => k + 1);
                  }}
                  allStudents={rawStudents}
                  allTeachers={rawTeachers}
                  allClasses={classes}
                  onRefresh={() => setRefreshKey((k) => k + 1)}
                />
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <h3 className="text-lg sm:text-2xl font-bold text-gray-900">Gestion des Classes</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setShowClassForm((previous) => !previous);
                        setClassMessage(null);
                      }}
                      className="flex min-h-11 items-center gap-2 px-4 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors text-sm whitespace-nowrap"
                    >
                      <Plus size={20} />
                      <span className="inline">
                        {showClassForm ? 'Fermer' : 'Ajouter Classe'}
                      </span>
                    </button>
                  </div>

                  {classMessage && (
                    <div
                      className={`rounded-xl border px-4 py-3 text-sm ${
                        classMessage.type === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-rose-200 bg-rose-50 text-rose-800'
                      }`}
                    >
                      {classMessage.text}
                    </div>
                  )}

                  {showClassForm && (
                    <ClassForm
                      saving={classSaving}
                      onCancel={() => setShowClassForm(false)}
                      onSubmit={handleSubmitClass}
                    />
                  )}

                  {classes.length === 0 && !showClassForm ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center">
                      <p className="text-sm font-semibold text-slate-700">Aucune classe pour le moment</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Cliquez sur « Ajouter Classe » pour créer la première classe de l’année.
                      </p>
                    </div>
                  ) : (
                    <ClassList classes={classes} onClick={(cls) => setSelectedClass(cls)} />
                  )}
                </>
              )}
            </div>
          )}

          {/* Page Bulletins officiels (1er trimestre) */}
          {currentPage === 'reports' && <BulletinsModule />}

          {/* Page Passages d'Années */}
          {currentPage === 'passages' && (
            <PassageAnneeModule />
          )}

          {/* Page Paiements */}
          {currentPage === 'payments' && (
            <PaymentsModule
              studentNames={studentNames}
              teacherNames={teacherNames}
            />
          )}

          {/* Page Images du site */}
          {currentPage === 'images' && <SiteImagesManager />}

          {/* Page Années scolaires */}
          {currentPage === 'academic-years' && <AcademicYearsManager />}

          {/* Page Badges QR & présence */}
          {currentPage === 'badges' && <BadgesModule />}

          {/* Page Badges du personnel (enseignants + administration) */}
          {currentPage === 'badges-staff' && <StaffBadgesModule />}

          {/* Page Cartes d'identité du personnel (recto/verso CR80) */}
          {currentPage === 'id-cards' && <StaffIdCardsModule />}

          {/* Page Terminaux scanners + paramètres */}
          {currentPage === 'attendance-control' && <TeacherAttendancePanel mode="center" />}
          {currentPage === 'terminals' && (
            <div className="space-y-4 sm:space-y-6">
              <TerminalsModule />
              <ScannerSettingsPanel />
            </div>
          )}
          </div>
        </main>
      </div>
    </div>
  );
}