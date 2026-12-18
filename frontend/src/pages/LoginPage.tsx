import { useState } from 'react';
import { ArrowRight, KeyRound, ShieldAlert, Smartphone } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authApi, extractApiError } from '../services/api';

export function LoginPage() {
  const { setSession } = useAuth();
  const navigate = useNavigate();

  const [countryCode, setCountryCode] = useState('+91');
  const [mobileNumber, setMobileNumber] = useState('');
  const [step, setStep] = useState<'MOBILE' | 'OTP'>('MOBILE');
  const [otpCode, setOtpCode] = useState('');
  const [devPreviewOtp, setDevPreviewOtp] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const res = await authApi.sendOtp({
        countryCode,
        mobileNumber,
        purpose: 'LOGIN',
      });

      if (!res.accountExists) {
        // Redirect unregistered users to account creation (Uber-like flow)
        navigate('/register', {
          state: { countryCode, mobileNumber, message: res.message },
        });
        return;
      }

      setDevPreviewOtp(res.devPreviewOtp || null);
      setInfoMessage(res.message);
      setStep('OTP');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authApi.verifyOtp({
        countryCode,
        mobileNumber,
        otpCode,
      });
      setSession(res.token, res.user);
      navigate('/dashboard');
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center items-center px-4 py-12 text-[#0F172A]">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-lg p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-2xl bg-[#4338CA] text-white flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-[#10B981]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0F172A]">Fog Mode</h1>
            <p className="text-xs text-slate-500">Multi-Leg Train Connection Protection</p>
          </div>
        </div>

        <h2 className="text-2xl font-bold text-[#0F172A] mb-1">
          {step === 'MOBILE' ? 'Sign in with mobile' : 'Enter verification code'}
        </h2>
        <p className="text-sm text-slate-500 mb-6">
          {step === 'MOBILE'
            ? 'Passwordless OTP login. Enter your registered mobile number.'
            : `We sent a 6-digit code to ${countryCode} ${mobileNumber}`}
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 p-3 rounded-xl bg-[#EEF2FF] border border-indigo-200 text-xs text-[#4338CA]">
            {infoMessage}
          </div>
        )}

        {devPreviewOtp && (
          <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            <span className="font-semibold">[DEV MOCK OTP]</span> Use code{' '}
            <span className="font-mono font-bold text-sm">{devPreviewOtp}</span> to verify (not production SMS).
          </div>
        )}

        {step === 'MOBILE' ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                Mobile Number
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-20 px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                  aria-label="Country Code"
                  required
                />
                <div className="relative flex-1">
                  <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="tel"
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="9876543210"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                    required
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {loading ? 'Checking account...' : 'Continue'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">
                6-Digit OTP
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-[#4338CA]"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-[#4338CA] hover:bg-[#3730A3] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify & Sign In'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('MOBILE');
                setOtpCode('');
                setDevPreviewOtp(null);
              }}
              className="w-full py-2 text-xs font-medium text-slate-600 hover:text-[#0F172A]"
            >
              Change mobile number
            </button>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-600">
          New to Fog Mode?{' '}
          <Link to="/register" className="text-[#4338CA] font-semibold hover:underline">
            Create an account
          </Link>
        </div>
      </div>
    </div>
  );
}
