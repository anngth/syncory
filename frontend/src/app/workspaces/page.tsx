'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

interface Workspace {
  _id?: string;
  id?: string;
  name?: string;
  description?: string;
  members?: unknown[];
}

function errorMessage(error: any, fallback: string): string {
  const message = error?.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  return typeof message === 'string' && message ? message : fallback;
}

export default function WorkspacesPage() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      router.replace('/auth/login');
      return;
    }

    apiClient
      .getWorkspaces()
      .then((payload) => {
        const list = Array.isArray(payload) ? payload : payload?.data ?? [];
        setWorkspaces(list);
      })
      .catch(() => setError('Could not load workspaces.'))
      .finally(() => setLoading(false));
  }, [router]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const workspace = await apiClient.createWorkspace({ name: name.trim() });
      router.push(`/workspaces/${workspace._id || workspace.id}`);
    } catch (err) {
      setError(errorMessage(err, 'Could not create workspace.'));
      setCreating(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-6 px-4 py-10">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Workspaces</h1>
          <p className="text-sm text-muted-foreground">{user?.fullName || user?.email || 'Signed in'}</p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            logout().finally(() => router.push('/auth/login'));
          }}
        >
          Log out
        </Button>
      </header>

      <form onSubmit={onCreate} className="flex gap-2">
        <Input
          aria-label="New workspace name"
          placeholder="New workspace name"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" disabled={creating || !name.trim()}>
          {creating ? 'Creating…' : 'Create'}
        </Button>
      </form>

      {loading ? <p className="text-sm text-muted-foreground">Loading workspaces…</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!loading && !error && workspaces.length === 0 ? (
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          No workspaces yet. Create one above, or ask a workspace admin to invite you.
        </p>
      ) : null}
      <ul className="space-y-2">
        {workspaces.map((workspace) => {
          const workspaceId = workspace._id || workspace.id;
          return (
            <li key={workspaceId || workspace.name}>
              <Link
                href={`/workspaces/${workspaceId}`}
                className="block rounded-lg border bg-card p-4 transition-colors hover:bg-accent"
              >
                <span className="font-medium">{workspace.name || 'Untitled workspace'}</span>
                {workspace.members ? (
                  <span className="ml-2 text-sm text-muted-foreground">
                    {workspace.members.length} member{workspace.members.length === 1 ? '' : 's'}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
