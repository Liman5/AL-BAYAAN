import { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div data-workspace-theme-root className="min-h-screen min-w-0 bg-slate-50 text-slate-900">
      {children}
    </div>
  );
}