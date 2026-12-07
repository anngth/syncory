import { redirect } from 'next/navigation';

// Normally unreachable: vite.config.ts redirects "/" to /auth/login before routing.
export const dynamic = 'force-dynamic';

export default function HomePage() {
  redirect('/auth/login');
}
