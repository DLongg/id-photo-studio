import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  User,
} from 'lucide-react';
import { ApiError, getStaffMe, getStaffToken, setStaffToken, staffLogin } from '../lib/api';
import { useToast } from '../components/Toast';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!getStaffToken()) return;
    getStaffMe()
      .then(() => navigate('/admin', { replace: true }))
      .catch(() => setStaffToken(null));
  }, [navigate]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setLoading(true);
    try {
      const res = await staffLogin(username.trim(), password);
      setStaffToken(res.token);
      showToast(`Xin chào, ${res.staff.displayName}!`, 'success');
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Tên đăng nhập hoặc mật khẩu chưa đúng. Vui lòng thử lại.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#FAF9F6] text-[#111827]">
      <header className="border-b border-[#E5E7EB] bg-white">
        <div className="mx-auto flex h-14 max-w-md items-center px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EBF7F4] text-[#0D7A6F]">
              <Camera className="h-5 w-5" />
            </span>
            <span className="text-base font-bold tracking-tight text-[#111827]">
              ID Photo Studio
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-md flex-col justify-center px-4 pt-12 pb-16 sm:px-6">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#111827]">Đăng nhập</h1>
          <p className="text-sm text-[#4B5563]">Dành cho nhân viên tiệm ảnh.</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="staff-username" className="block text-sm font-bold text-[#111827]">
              Tên đăng nhập
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="staff-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setError(null);
                }}
                placeholder="Nhập tên đăng nhập"
                className="studio-input pl-10"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="staff-password" className="block text-sm font-bold text-[#111827]">
              Mật khẩu
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4.5 w-4.5 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="staff-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Nhập mật khẩu"
                className="studio-input pr-11 pl-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#4B5563] transition hover:bg-[#F3F4F6]"
              >
                {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-5 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-[#0B665C] active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4.5 w-4.5 animate-spin" />
                <span>Đang đăng nhập...</span>
              </>
            ) : (
              <>
                <LogIn className="h-4.5 w-4.5" />
                <span>Đăng nhập</span>
              </>
            )}
          </button>
        </form>

        <div className="mt-7 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D7A6F] hover:text-[#0B665C]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Về trang khách hàng</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
