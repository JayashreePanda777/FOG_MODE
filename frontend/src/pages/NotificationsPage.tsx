import { useEffect, useState } from 'react';
import { Bell, CheckCheck, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { RiskBadge } from '../components/RiskBadge';
import { extractApiError, notificationsApi } from '../services/api';
import type { AppNotification } from '../types';

export function NotificationsPage({ onUnreadChange }: { onUnreadChange?: () => void }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const list = await notificationsApi.list();
      setItems(list);
      onUnreadChange?.();
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleMarkRead = async (id: string) => {
    await notificationsApi.markRead(id);
    await load();
  };

  const handleMarkAll = async () => {
    await notificationsApi.markAllRead();
    await load();
  };

  if (loading) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading notifications...</div>;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Notification Centre</h1>
          <p className="text-sm text-slate-500">
            Amazon SNS & in-app connection protection alerts (deduplicated).
          </p>
        </div>
        {items.some((i) => !i.readStatus) && (
          <button
            onClick={handleMarkAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F172A] hover:bg-[#EEF2FF]"
          >
            <CheckCheck className="w-4 h-4 text-[#4338CA]" /> Mark all read
          </button>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <div className="text-sm font-semibold text-[#0B1D39]">All caught up</div>
          <p className="text-xs text-slate-500 mt-1">
            Delay alerts, platform changes, and high/critical connection warnings appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.notificationId}
              className={`rounded-2xl border p-4 transition-colors ${
                n.readStatus ? 'bg-white border-slate-200' : 'bg-[#EEF2FF]/60 border-indigo-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <RiskBadge risk={n.riskLevel} />
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {n.channelsDispatched.join(' + ')}
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </span>
              </div>

              <h3 className="text-sm font-bold text-[#0B1D39]">{n.title}</h3>
              <p className="text-xs text-slate-600 mt-1">{n.message}</p>

              <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700">
                <strong>Recommended Action:</strong> {n.recommendedAction}
              </div>

              <div className="mt-3 flex items-center justify-between text-xs">
                <Link
                  to={`/journeys/${n.journeyId}`}
                  className="inline-flex items-center gap-1 text-[#4338CA] font-semibold hover:underline"
                >
                  Open Live Journey Monitor <ExternalLink className="w-3 h-3" />
                </Link>
                {!n.readStatus && (
                  <button
                    onClick={() => handleMarkRead(n.notificationId)}
                    className="text-slate-600 hover:text-[#0B1D39] font-medium"
                  >
                    Mark as read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
