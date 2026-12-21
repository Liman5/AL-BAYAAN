import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ANDROID_PORTAL_RELEASE, ANDROID_UPDATE_DOWNLOAD, androidPortalUpdate } from '@/lib/androidPortalRelease';

export const dynamic = 'force-dynamic';

export default async function AndroidUpdatePage() {
  const update = androidPortalUpdate((await headers()).get('user-agent') ?? '');
  if (!update.required) redirect('/');

  return (
    <main className="grid min-h-dvh place-items-center bg-[#064e3b] p-5 text-[#14382c]">
      <section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl sm:p-9" aria-labelledby="update-title">
        <img src="/brand/al-bayaan-192.png" alt="" width="64" height="64" className="mb-5 rounded-2xl" />
        <p className="text-sm font-bold uppercase tracking-wider text-emerald-700">AL-BAYAAN · Android</p>
        <h1 id="update-title" className="mt-2 text-3xl font-extrabold">Mise à jour obligatoire</h1>
        <p className="mt-3 text-slate-700">Installez la version {ANDROID_PORTAL_RELEASE.latest} pour accéder à votre espace scolaire.</p>
        {update.installed && <p className="mt-2 text-sm text-slate-600">Version installée : {update.installed}</p>}
        <a href={ANDROID_UPDATE_DOWNLOAD} download className="mt-6 flex min-h-12 items-center justify-center rounded-xl bg-[#064e3b] px-4 py-3 text-center font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
          Télécharger la mise à jour
        </a>
        <p className="mt-4 text-sm leading-relaxed text-slate-600">Une fois le téléchargement terminé, ouvrez le fichier APK depuis vos téléchargements, puis confirmez l’installation et rouvrez AL-BAYAAN.</p>
      </section>
    </main>
  );
}
