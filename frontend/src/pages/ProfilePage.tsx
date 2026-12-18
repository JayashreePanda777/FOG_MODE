import { useState } from 'react';
import { CheckCircle2, Save, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractApiError, userApi } from '../services/api';
import type { NotificationPreferences } from '../types';

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [prefs, setPrefs] = useState<NotificationPreferences>(
    user?.notificationPreferences || {
      inAppEnabled: true,
      smsEnabled: true,
      minRiskLevel: 'MODERATE',
      notifyOnPlatformChange: true,
      notifyOnDelayMinutes: 15,
    },
  );
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      await userApi.updateProfile({
        fullName,
        notificationPreferences: prefs,
      });
      await refreshUser();
      setSavedMsg('Profile & alert preferences updated.');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1D39]">Profile & Alert Settings</h1>
        <p className="text-sm text-slate-500">
          Manage your account details and Amazon SNS notification thresholds.
        </p>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {savedMsg}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="w-11 h-11 rounded-2xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#0F172A]">{user?.e164Mobile}</div>
            <div className="text-xs text-slate-500">Verified Passwordless Mobile Account</div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
            required
          />
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-100">
          <h2 className="text-sm font-bold text-[#0B1D39]">Notification Preferences</h2>

          <label className="flex items-center justify-between text-sm text-slate-700">
            <span>In-app notifications</span>
            <input
              type="checkbox"
              checked={prefs.inAppEnabled}
              onChange={(e) => setPrefs({ ...prefs, inAppEnabled: e.target.checked })}
            />
          </label>

          <label className="flex items-center justify-between text-sm text-slate-700">
            <span>Amazon SNS SMS alerts (HIGH / CRITICAL risk)</span>
            <input
              type="checkbox"
              checked={prefs.smsEnabled}
              onChange={(e) => setPrefs({ ...prefs, smsEnabled: e.target.checked })}
            />
          </label>

          <label className="flex items-center justify-between text-sm text-slate-700">
            <span>Notify on platform changes</span>
            <input
              type="checkbox"
              checked={prefs.notifyOnPlatformChange}
              onChange={(e) => setPrefs({ ...prefs, notifyOnPlatformChange: e.target.checked })}
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Minimum Risk Level to Alert
              </label>
              <select
                value={prefs.minRiskLevel}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    minRiskLevel: e.target.value as NotificationPreferences['minRiskLevel'],
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="LOW">LOW (all updates)</option>
                <option value="MODERATE">MODERATE</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Delay Alert Threshold (minutes)
              </label>
              <input
                type="number"
                min={5}
                max={240}
                value={prefs.notifyOnDelayMinutes}
                onChange={(e) =>
                  setPrefs({ ...prefs, notifyOnDelayMinutes: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white text-sm font-semibold disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>
    </div>
  );
}
