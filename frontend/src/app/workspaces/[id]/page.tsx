'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api-client';
import { socketClient } from '@/lib/socket-client';
import { cn, formatMessageTime, getInitials, getAvatarColor } from '@/lib/utils';

interface UserRef {
  _id: string;
  fullName?: string;
  username?: string;
  email?: string;
}

interface Member {
  userId: UserRef | string;
  role?: string;
}

interface Workspace {
  _id: string;
  name: string;
  ownerId: string;
  members: Member[];
}

interface Channel {
  _id: string;
  name: string;
  type: string;
  topic?: string;
  members: Member[];
}

interface Message {
  _id: string;
  content: string;
  channelId: string;
  senderId: UserRef | string;
  createdAt: string;
  isEdited?: boolean;
}

/** A reference may be a raw id or a populated object. */
function refId(ref: unknown): string {
  if (ref && typeof ref === 'object' && '_id' in ref) return String((ref as { _id: unknown })._id);
  return String(ref ?? '');
}

function displayName(user: UserRef | string | undefined, fallback = 'Unknown'): string {
  if (!user || typeof user === 'string') return fallback;
  return user.fullName || user.username || user.email || fallback;
}

function errorMessage(error: any, fallback: string): string {
  const message = error?.response?.data?.message;
  if (Array.isArray(message)) return message.join(' ');
  return typeof message === 'string' && message ? message : fallback;
}

function asList<T>(payload: any): T[] {
  return Array.isArray(payload) ? payload : payload?.data ?? [];
}

export default function WorkspacePage() {
  const params = useParams<{ id: string }>();
  const workspaceId = params.id;
  const router = useRouter();

  const [userId, setUserId] = useState<string>('');
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  // Which channel `messages` belongs to; while it differs from currentId, that channel is loading.
  const [messagesFor, setMessagesFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [typingIds, setTypingIds] = useState<string[]>([]);

  const [showNewChannel, setShowNewChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelPrivate, setNewChannelPrivate] = useState(false);

  const [showInvite, setShowInvite] = useState(false);
  const [inviteQuery, setInviteQuery] = useState('');
  const [inviteResults, setInviteResults] = useState<UserRef[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const lastTypingSent = useRef(0);
  const joinedChannel = useRef<string | null>(null);

  const currentChannel = channels.find((c) => c._id === currentId) || null;
  const loadingMessages = !!currentId && messagesFor !== currentId;
  const visibleMessages = loadingMessages ? [] : messages;
  const isMemberOf = useCallback(
    (channel: Channel) => channel.members.some((m) => refId(m.userId) === userId),
    [userId],
  );
  const canPost = !!currentChannel && isMemberOf(currentChannel);

  const memberNames = useMemo(() => {
    const names = new Map<string, string>();
    // Message senders arrive populated, so they also fill in names the workspace payload lacks.
    messages.forEach((m) => {
      if (typeof m.senderId === 'object') names.set(refId(m.senderId), displayName(m.senderId));
    });
    workspace?.members.forEach((m) => {
      if (typeof m.userId === 'object') names.set(refId(m.userId), displayName(m.userId));
    });
    return names;
  }, [workspace, messages]);

  const myRole = workspace?.members.find((m) => refId(m.userId) === userId)?.role;
  const canInvite = !!workspace && (refId(workspace.ownerId) === userId || myRole === 'admin' || myRole === 'owner');

  // ---- Initial load
  const loadChannels = useCallback(async () => {
    const list = asList<Channel>(await apiClient.getWorkspaceChannels(workspaceId));
    setChannels(list);
    return list;
  }, [workspaceId]);

  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      router.replace('/auth/login');
      return;
    }
    socketClient.connect(token);

    Promise.all([apiClient.getWorkspace(workspaceId), apiClient.getWorkspaceChannels(workspaceId)])
      .then(([ws, payload]) => {
        const list = asList<Channel>(payload);
        const mine = localStorage.getItem('userId') || '';
        setUserId(mine);
        setWorkspace(ws);
        setChannels(list);
        const first = list.find((c) => c.members.some((m) => refId(m.userId) === mine)) || list[0];
        if (first) selectChannel(first._id);
      })
      .catch((err) => setError(errorMessage(err, 'Could not open this workspace.')));
  }, [workspaceId, router]);

  // ---- Messages for the selected channel
  useEffect(() => {
    if (!currentId) return;
    let cancelled = false;
    apiClient
      .getMessages(currentId, 1, 50)
      .then((payload) => {
        if (cancelled) return;
        // The API returns the latest page already in chronological order (oldest first).
        setMessages(asList<Message>(payload));
        setMessagesFor(currentId);
      })
      .catch((err) => !cancelled && setError(errorMessage(err, 'Could not load messages.')));
    return () => {
      cancelled = true;
    };
  }, [currentId]);

  // ---- Socket room for the selected channel (members only; the server refuses others)
  const currentIsMember = !!currentChannel && isMemberOf(currentChannel);
  useEffect(() => {
    if (!currentId || !userId || !currentIsMember) return;
    const channelId = currentId;
    const join = () => socketClient.joinChannel(channelId);
    join();
    joinedChannel.current = channelId;
    const offConnect = socketClient.onChat('connect', join); // rejoin after a reconnect
    return () => {
      offConnect();
      socketClient.leaveChannel(channelId);
      joinedChannel.current = null;
    };
  }, [currentId, userId, currentIsMember]);

  // ---- Realtime events
  useEffect(() => {
    const offNew = socketClient.onChat('newMessage', (message: Message) => {
      if (refId(message.channelId) !== joinedChannel.current) return;
      setMessages((prev) => (prev.some((m) => m._id === message._id) ? prev : [...prev, message]));
      setTypingIds((prev) => prev.filter((id) => id !== refId(message.senderId)));
    });
    const offEdited = socketClient.onChat('messageEdited', (message: Message) => {
      setMessages((prev) => prev.map((m) => (m._id === message._id ? { ...m, ...message } : m)));
    });
    const offDeleted = socketClient.onChat('messageDeleted', ({ messageId }: { messageId: string }) => {
      setMessages((prev) => prev.filter((m) => m._id !== messageId));
    });
    // Someone opened the channel; membership may have changed, so refresh counts and Join buttons.
    const offJoined = socketClient.onChat('userJoined', () => {
      loadChannels().catch(() => undefined);
    });
    const offError = socketClient.onChat('error', (data: { message?: string }) => {
      if (data?.message) setError(data.message);
    });
    const offTyping = socketClient.onTyping(
      'userTyping',
      (data: { userId: string; channelId: string; isTyping: boolean }) => {
        if (data.channelId !== joinedChannel.current) return;
        setTypingIds((prev) => {
          const rest = prev.filter((id) => id !== data.userId);
          return data.isTyping ? [...rest, data.userId] : rest;
        });
      },
    );
    return () => {
      offNew();
      offEdited();
      offDeleted();
      offJoined();
      offError();
      offTyping();
    };
  }, [loadChannels]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, currentId]);

  // ---- Actions
  async function onSend(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !currentChannel) return;
    setDraft('');
    socketClient.stopTyping(currentChannel._id);
    const payload = { content, type: 'text', channelId: currentChannel._id, workspaceId };
    if (socketClient.isChatConnected()) {
      socketClient.sendMessage(payload); // the server echoes it back as newMessage
      return;
    }
    try {
      const message = await apiClient.sendMessage(payload);
      setMessages((prev) => [...prev, message]);
    } catch (err) {
      setError(errorMessage(err, 'Could not send the message.'));
      setDraft(content);
    }
  }

  function selectChannel(channelId: string) {
    setTypingIds([]);
    setCurrentId(channelId);
  }

  /** `at` is the input event's timeStamp, used to send at most one typing event per 2 s. */
  function onDraftChange(value: string, at: number) {
    setDraft(value);
    if (!currentChannel || !canPost) return;
    if (value && at - lastTypingSent.current > 2000) {
      lastTypingSent.current = at;
      socketClient.startTyping(currentChannel._id);
    }
  }

  async function onDelete(message: Message) {
    if (!currentChannel) return;
    if (socketClient.isChatConnected()) {
      socketClient.deleteMessage(message._id, currentChannel._id);
      return;
    }
    try {
      await apiClient.deleteMessage(message._id);
      setMessages((prev) => prev.filter((m) => m._id !== message._id));
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the message.'));
    }
  }

  async function onJoin(channel: Channel) {
    try {
      await apiClient.addChannelMember(channel._id, userId);
      await loadChannels();
      selectChannel(channel._id);
    } catch (err) {
      setError(errorMessage(err, 'Could not join the channel.'));
    }
  }

  async function onLeave(channel: Channel) {
    try {
      await apiClient.removeChannelMember(channel._id, userId);
      await loadChannels();
    } catch (err) {
      setError(errorMessage(err, 'Could not leave the channel.'));
    }
  }

  async function onCreateChannel(event: FormEvent) {
    event.preventDefault();
    const name = newChannelName.trim().toLowerCase().replace(/\s+/g, '-');
    if (!name) return;
    try {
      const channel = await apiClient.createChannel({
        name,
        type: newChannelPrivate ? 'private' : 'public',
        workspaceId,
      });
      await loadChannels();
      selectChannel(channel._id);
      setNewChannelName('');
      setNewChannelPrivate(false);
      setShowNewChannel(false);
    } catch (err) {
      setError(errorMessage(err, 'Could not create the channel.'));
    }
  }

  async function onSearchUsers(event: FormEvent) {
    event.preventDefault();
    if (!inviteQuery.trim()) return;
    try {
      const found = asList<UserRef>(await apiClient.searchUsers(inviteQuery.trim()));
      const existing = new Set(workspace?.members.map((m) => refId(m.userId)));
      setInviteResults(found.filter((u) => !existing.has(refId(u))));
      if (!found.length) setNotice('No users match that search.');
    } catch (err) {
      setError(errorMessage(err, 'Could not search users.'));
    }
  }

  async function onInvite(user: UserRef) {
    try {
      await apiClient.addWorkspaceMember(workspaceId, refId(user));
      setWorkspace(await apiClient.getWorkspace(workspaceId));
      setInviteResults((prev) => prev.filter((u) => refId(u) !== refId(user)));
      setNotice(`${displayName(user)} was added to the workspace.`);
    } catch (err) {
      setError(errorMessage(err, 'Could not add that user.'));
    }
  }

  // ---- Render
  if (error && !workspace) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-4 px-4 py-10">
        <p className="text-sm text-destructive">{error}</p>
        <Link href="/workspaces" className="text-sm text-primary underline-offset-4 hover:underline">
          Back to workspaces
        </Link>
      </main>
    );
  }

  const typingNames = typingIds.filter((id) => id !== userId).map((id) => memberNames.get(id) || 'Someone');

  return (
    <div className="flex h-screen flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="flex max-h-[45vh] w-full shrink-0 flex-col gap-4 overflow-y-auto border-b bg-muted/40 p-4 md:max-h-none md:w-64 md:border-b-0 md:border-r">
        <div>
          <Link href="/workspaces" className="text-xs text-muted-foreground hover:underline">
            ← All workspaces
          </Link>
          <h1 className="mt-1 truncate text-lg font-semibold">{workspace?.name ?? 'Loading…'}</h1>
          {workspace ? (
            <p className="text-xs text-muted-foreground">
              {workspace.members.length} member{workspace.members.length === 1 ? '' : 's'}
            </p>
          ) : null}
        </div>

        <section>
          <div className="mb-1 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Channels</h2>
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={() => setShowNewChannel((v) => !v)}
            >
              {showNewChannel ? 'Cancel' : '+ New'}
            </button>
          </div>

          {showNewChannel ? (
            <form onSubmit={onCreateChannel} className="mb-2 space-y-2 rounded-md border bg-background p-2">
              <Input
                aria-label="Channel name"
                placeholder="e.g. general"
                value={newChannelName}
                maxLength={80}
                onChange={(e) => setNewChannelName(e.target.value)}
                className="h-8"
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={newChannelPrivate}
                  onChange={(e) => setNewChannelPrivate(e.target.checked)}
                />
                Private (only invited members)
              </label>
              <Button type="submit" size="sm" className="w-full" disabled={!newChannelName.trim()}>
                Create channel
              </Button>
            </form>
          ) : null}

          {channels.length === 0 ? (
            <p className="text-xs text-muted-foreground">No channels yet. Create the first one.</p>
          ) : null}
          <ul className="space-y-0.5">
            {channels.map((channel) => {
              const member = isMemberOf(channel);
              return (
                <li key={channel._id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => selectChannel(channel._id)}
                    className={cn(
                      'flex-1 truncate rounded px-2 py-1 text-left text-sm hover:bg-accent',
                      channel._id === currentId && 'bg-accent font-medium',
                      !member && 'text-muted-foreground',
                    )}
                  >
                    {channel.type === 'private' ? '🔒' : '#'} {channel.name}
                  </button>
                  {!member ? (
                    <button
                      type="button"
                      onClick={() => onJoin(channel)}
                      className="rounded px-1.5 text-xs text-primary hover:underline"
                    >
                      Join
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        {canInvite ? (
          <section>
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Members</h2>
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => {
                  setShowInvite((v) => !v);
                  setInviteResults([]);
                  setNotice(null);
                }}
              >
                {showInvite ? 'Close' : '+ Invite'}
              </button>
            </div>
            {showInvite ? (
              <div className="space-y-2 rounded-md border bg-background p-2">
                <form onSubmit={onSearchUsers} className="flex gap-1">
                  <Input
                    aria-label="Search users by name, username or email"
                    placeholder="Name, username or email"
                    value={inviteQuery}
                    onChange={(e) => setInviteQuery(e.target.value)}
                    className="h-8"
                  />
                  <Button type="submit" size="sm" variant="outline">
                    Find
                  </Button>
                </form>
                <ul className="space-y-1">
                  {inviteResults.map((user) => (
                    <li key={refId(user)} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate">
                        {displayName(user)} <span className="text-muted-foreground">@{user.username}</span>
                      </span>
                      <button type="button" className="text-primary hover:underline" onClick={() => onInvite(user)}>
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}
        {notice ? <p className="text-xs text-muted-foreground">{notice}</p> : null}
      </aside>

      {/* Chat */}
      <main className="flex min-h-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 className="truncate font-semibold">
              {currentChannel ? `${currentChannel.type === 'private' ? '🔒' : '#'} ${currentChannel.name}` : 'No channel selected'}
            </h2>
            {currentChannel ? (
              <p className="text-xs text-muted-foreground">
                {currentChannel.members.length} member{currentChannel.members.length === 1 ? '' : 's'}
                {currentChannel.topic ? ` · ${currentChannel.topic}` : ''}
              </p>
            ) : null}
          </div>
          {currentChannel && canPost && currentChannel.type === 'public' ? (
            <Button size="sm" variant="outline" onClick={() => onLeave(currentChannel)}>
              Leave
            </Button>
          ) : null}
        </header>

        {error ? (
          <div className="flex items-center justify-between gap-2 bg-destructive/10 px-4 py-2 text-sm text-destructive">
            <span>{error}</span>
            <button type="button" className="text-xs underline" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
          {loadingMessages ? <p className="text-sm text-muted-foreground">Loading messages…</p> : null}
          {!loadingMessages && currentChannel && visibleMessages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No messages yet. Say hello 👋</p>
          ) : null}
          {visibleMessages.map((message) => {
            const name = displayName(message.senderId, memberNames.get(refId(message.senderId)));
            const mine = refId(message.senderId) === userId;
            return (
              <div key={message._id} className="group flex gap-3">
                <div
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white',
                    getAvatarColor(name),
                  )}
                  aria-hidden
                >
                  {getInitials(name)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold">{name}</span>
                    <span className="text-xs text-muted-foreground">{formatMessageTime(message.createdAt)}</span>
                    {message.isEdited ? <span className="text-xs text-muted-foreground">(edited)</span> : null}
                    {mine ? (
                      <button
                        type="button"
                        onClick={() => onDelete(message)}
                        className="ml-auto text-xs text-muted-foreground opacity-0 hover:text-destructive focus:opacity-100 group-hover:opacity-100"
                      >
                        Delete
                      </button>
                    ) : null}
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        <div className="h-5 px-4 text-xs text-muted-foreground">
          {typingNames.length ? `${typingNames.join(', ')} ${typingNames.length > 1 ? 'are' : 'is'} typing…` : ''}
        </div>

        {currentChannel && !canPost ? (
          <div className="flex items-center justify-between gap-2 border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">You are not a member of this channel.</span>
            {currentChannel.type === 'public' ? (
              <Button size="sm" onClick={() => onJoin(currentChannel)}>
                Join channel
              </Button>
            ) : null}
          </div>
        ) : (
          <form onSubmit={onSend} className="flex gap-2 border-t px-4 py-3">
            <Input
              aria-label="Message"
              placeholder={currentChannel ? `Message #${currentChannel.name}` : 'Create a channel to start chatting'}
              value={draft}
              disabled={!currentChannel}
              onChange={(e) => onDraftChange(e.target.value, e.timeStamp)}
            />
            <Button type="submit" disabled={!currentChannel || !draft.trim()}>
              Send
            </Button>
          </form>
        )}
      </main>
    </div>
  );
}
