import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../api/client';
import styles from './NotificationBar.module.css';

type Kind = 'action' | 'approved' | 'rejected';
type Item = { key: string; kind: Kind; title: string; detail: string; href: string; at: string | null };
type Feed = { items: Item[]; needsAction: number; updates: number };

const parseWhen = (value: string | null) => {
  if (!value) return null;
  const raw = value.includes('T') ? value : value.replace(' ', 'T');
  const date = new Date(raw.endsWith('Z') ? raw : `${raw}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};
const timeAgo = (value: string | null) => {
  const date = parseWhen(value);
  if (!date) return '';
  const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return date.toLocaleDateString('en-NG', { day: '2-digit', month: 'short' });
};
const ICONS: Record<Kind, ReactNode> = {
  action: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8v4l2.8 1.7"/><circle cx="12" cy="12" r="8.4"/></svg>,
  approved: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.2 4L19 6.8"/></svg>,
  rejected: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"><path d="m7 7 10 10M17 7 7 17"/></svg>,
};
const countLabel = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const Bell = ({ active = false }: { active?: boolean }) => <span className={`${styles.bell} ${active ? styles.bellActive : ''}`} aria-hidden>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 9a6 6 0 0 0-12 0c0 7-2.5 7-2.5 7h17S18 16 18 9"/><path d="M10 20a2.2 2.2 0 0 0 4 0"/></svg>
  {active && <i className={styles.pulse} aria-hidden/>}
</span>;

export type NotificationAudience = 'admin' | 'student';

export function NotificationBar({ audience }: { audience: NotificationAudience }) {
  const isAdmin = audience === 'admin';
  const [feed, setFeed] = useState<Feed>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const current = ++request.current;
    try {
      const next = await apiClient.request<Feed>('notifications');
      if (current === request.current) { setFeed(next); setFailed(false); }
    } catch {
      // A dashboard notification must never block the page behind it.
      if (current === request.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    const refresh = () => { void load(); };
    window.addEventListener('api:write-success', refresh);
    window.addEventListener('notifications:refresh', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('api:write-success', refresh);
      window.removeEventListener('notifications:refresh', refresh);
    };
  }, [load]);

  const items = feed?.items ?? [];
  const actionCount = items.filter((item) => item.kind === 'action').length;
  const updateCount = items.length - actionCount;
  const updateKeys = items.filter((item) => item.kind !== 'action').map((item) => item.key);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const markRead = async (keys: string[]) => {
    if (!keys.length || busy) return;
    setBusy(true);
    setFeed((current) => {
      if (!current) return current;
      const items = current.items.filter((item) => item.kind === 'action' || !keys.includes(item.key));
      return {
        ...current,
        items,
        needsAction: items.filter((item) => item.kind === 'action').length,
        updates: items.filter((item) => item.kind !== 'action').length,
      };
    });
    try {
      await apiClient.request('notifications/read', { method: 'POST', body: { keys } });
    } catch {
      void load();
    } finally {
      setBusy(false);
    }
  };

  if (!feed) return <section className={styles.bar} aria-label={isAdmin ? 'Admin notifications' : 'Your notifications'}>
    <div className={styles.summary} role="status">
      <Bell />
      <span className={styles.copy}>
        <strong>{failed ? 'Notifications unavailable' : 'Checking notifications…'}</strong>
        <span>{failed ? "We couldn't load them. We'll try again automatically." : 'Looking for approvals and recent decisions.'}</span>
      </span>
    </div>
  </section>;

  if (!items.length) return <section className={styles.bar} aria-label={isAdmin ? 'Admin notifications' : 'Your notifications'}>
    <div className={styles.summary} role="status">
      <Bell />
      <span className={styles.copy}>
        <strong>{isAdmin ? 'Nothing needs your approval' : "You're all caught up"}</strong>
        <span>{isAdmin ? 'No pending approvals or recent decisions.' : 'No request updates waiting for you.'}</span>
      </span>
      <span className={styles.quiet}>All clear</span>
    </div>
  </section>;

  const summary = actionCount
    ? isAdmin ? `${countLabel(actionCount, 'approval', 'approvals')} waiting for you` : `${countLabel(actionCount, 'request', 'requests')} waiting for review`
    : isAdmin ? countLabel(items.length, 'recent decision', 'recent decisions') : `${countLabel(items.length, 'new update', 'new updates')} on your requests`;
  const sub = actionCount
    ? updateCount
      ? isAdmin ? `Includes ${countLabel(updateCount, 'recent decision', 'recent decisions')}` : `${countLabel(updateCount, 'decision update', 'decision updates')} from admins`
      : isAdmin ? 'Open to review; approvals stay until decided' : 'We will let you know when an admin decides'
    : isAdmin ? 'Approvals and rejections by other admins' : 'Approvals and rejections on your requests';
  const groups: { label: string; items: Item[] }[] = [
    { label: isAdmin ? 'Needs your attention' : 'Waiting for review', items: items.filter((item) => item.kind === 'action') },
    { label: isAdmin ? 'Recent decisions' : 'Recent updates', items: items.filter((item) => item.kind !== 'action') },
  ].filter((group) => group.items.length);

  return <section className={styles.bar} aria-label={isAdmin ? 'Admin notifications' : 'Your notifications'}>
    <button type="button" className={styles.summary} aria-expanded={open} aria-controls="notification-panel" aria-label={`${summary}. ${sub}`} onClick={() => setOpen((value) => !value)}>
      <Bell active={actionCount > 0} />
      <span className={styles.copy} aria-live="polite">
        <strong>{summary}</strong>
        <span>{sub}</span>
      </span>
      <span className={styles.metrics} aria-hidden>
        {actionCount > 0 && <span className={`${styles.metric} ${styles.metricAction}`}><b>{actionCount}</b>{isAdmin ? 'to review' : 'pending'}</span>}
        {updateCount > 0 && <span className={`${styles.metric} ${styles.metricUpdate}`}><b>{updateCount}</b>{isAdmin ? 'decisions' : 'updates'}</span>}
      </span>
      <span className={styles.badge} aria-label={`${items.length} notifications needing attention`}>{items.length}</span>
      <svg className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6"/></svg>
    </button>
    {open && <div className={styles.panel} id="notification-panel">
      <div className={styles.panelHead}>
        <div><strong>{isAdmin ? 'Approvals & updates' : 'Your updates'}</strong><span>{isAdmin ? 'Approvals stay until decided; updates can be marked read.' : 'Pending requests stay until decided; updates can be marked read.'}</span></div>
        {updateKeys.length > 0 && <button type="button" className={styles.markAll} disabled={busy} onClick={() => void markRead(updateKeys)}>Mark updates as read</button>}
      </div>
      <div className={styles.list}>
        {groups.map((group) => <div className={styles.group} key={group.label}>
          <p className={styles.groupLabel}>{group.label}</p>
          {group.items.map((item) => <Link key={item.key} className={styles.item} data-kind={item.kind} to={item.href} onClick={item.kind === 'action' ? undefined : () => void markRead([item.key])}>
            <span className={styles.itemIcon} aria-hidden>{ICONS[item.kind]}</span>
            <span className={styles.itemCopy}>
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
              <small>{timeAgo(item.at)}</small>
            </span>
            <span className={styles.itemState}>{item.kind === 'action' ? (isAdmin ? 'Review' : 'Pending') : item.kind === 'approved' ? 'Approved' : 'Rejected'}</span>
          </Link>)}
        </div>)}
      </div>
    </div>}
  </section>;
}
