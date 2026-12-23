import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DEFAULT_SHOP_SETTINGS,
  VIETQR_BANKS,
  type BackgroundColor,
  type PhotoSpec,
  type ShopSettings,
  type StaffUserDTO,
} from '@id-photo/shared';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  CalendarClock,
  ChevronRight,
  Info,
  Loader2,
  LogOut,
  QrCode,
  Save,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ApiError,
  getPublicConfig,
  getStaffMe,
  getStaffSettings,
  getStaffToken,
  runStaffMaintenanceCleanup,
  setStaffToken,
  updateStaffSettings,
} from '../lib/api';
import { formatVnd } from '../lib/format';
import { StaffLayout } from '../components/StaffLayout';
import { useToast } from '../components/Toast';

type SettingsSection =
  | null
  | 'shop'
  | 'specs'
  | 'vietqr'
  | 'rules'
  | 'notifications'
  | 'staff';

export function AdminSettingsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [staff, setStaff] = useState<StaffUserDTO | null>(null);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SHOP_SETTINGS);
  const [savedSettings, setSavedSettings] = useState<ShopSettings>(DEFAULT_SHOP_SETTINGS);
  const [activeSection, setActiveSection] = useState<SettingsSection>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningCleanup, setRunningCleanup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = staff?.role === 'admin';
  const dirty = isAdmin && JSON.stringify(settings) !== JSON.stringify(savedSettings);

  useEffect(() => {
    if (!dirty && !saving) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty, saving]);

  function canLeave() {
    if (saving) {
      showToast('Đang lưu cài đặt. Vui lòng chờ.', 'info');
      return false;
    }
    return !dirty || window.confirm('Cài đặt chưa được lưu. Bỏ các thay đổi?');
  }

  const loadData = useCallback(async () => {
    if (!getStaffToken()) {
      navigate('/admin/login', { replace: true });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const me = await getStaffMe();
      setStaff(me);

      if (me.role === 'admin') {
        const cfg = await getStaffSettings();
        setSavedSettings(cfg);
        setSettings(cfg);
      } else {
        const pub = await getPublicConfig();
        setSettings((prev) => ({
          ...prev,
          shopName: pub.shopName,
          tagline: pub.tagline,
          address: pub.address,
          openHours: pub.openHours,
          phone: pub.phone,
          zaloUrl: pub.zaloUrl,
          facebookUrl: pub.facebookUrl ?? '',
          maxRevisions: pub.maxRevisions,
          holdDays: pub.holdDays,
          photoSpecs: pub.photoSpecs,
        }));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate('/admin/login', { replace: true });
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Không thể tải cấu hình.');
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!isAdmin || !dirty || saving) return;
    const submitted = settings;
    setSaving(true);
    setError(null);
    try {
      const saved = await updateStaffSettings(submitted);
      setSavedSettings(saved);
      setSettings((draft) => draft === submitted ? saved : draft);
      showToast('Đã lưu cài đặt tiệm thành công!', 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        navigate('/admin/login', { replace: true });
        return;
      }
      const msg = err instanceof ApiError ? err.message : 'Không thể lưu cài đặt.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleRunCleanup() {
    if (!isAdmin || runningCleanup || !window.confirm('Đánh dấu đơn hết hạn và xóa ảnh quá hạn lưu trữ? Không thể khôi phục ảnh đã xóa.')) return;
    setRunningCleanup(true);
    try {
      const result = await runStaffMaintenanceCleanup();
      showToast(
        `Đã dọn dẹp: ${result.expiredOrders} đơn hết hạn, ${result.purgedOrders} đơn xóa ảnh R2.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'Không thể chạy dọn dẹp lúc này.',
        'error'
      );
    } finally {
      setRunningCleanup(false);
    }
  }

  function handleLogout() {
    if (!canLeave()) return;
    setStaffToken(null);
    showToast('Đã đăng xuất.', 'info');
    navigate('/admin/login', { replace: true });
  }

  function updateSpec(index: number, patch: Partial<PhotoSpec>) {
    setSettings((prev) => ({
      ...prev,
      photoSpecs: prev.photoSpecs.map((spec, idx) =>
        idx === index ? { ...spec, ...patch } : spec
      ),
    }));
  }

  const initials = staff?.displayName
    ? staff.displayName
        .split(' ')
        .map((part) => part[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'AD';

  return (
    <StaffLayout shopName={isAdmin ? savedSettings.shopName : settings.shopName} canLeave={canLeave}>
      <div className="space-y-5">
        {loading ? (
          <div className="studio-card flex flex-col items-center justify-center gap-2 py-14">
            <Loader2 className="h-6 w-6 animate-spin text-[#0D7A6F]" />
            <p className="text-sm text-[#6B7280]">Đang tải cài đặt...</p>
          </div>
        ) : error && activeSection === null ? (
          <div role="alert" className="studio-card space-y-3 p-5 text-center">
            <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
            <p className="text-sm text-rose-800">{error}</p>
            <button type="button" onClick={() => void loadData()} className="rounded-xl bg-[#EBF7F4] px-4 py-2 text-sm font-bold text-[#0D7A6F]">Thử lại</button>
          </div>
        ) : activeSection === null ? (
          /* ================= T5 TOP-LEVEL GROUPED MENU ================= */
          <>
            <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
              Cài đặt
            </h1>

            {!isAdmin && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-[#F59E0B]/50 bg-[#FFF7E6] px-4 py-3 text-sm text-[#92400E]">
                <Info className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#D97706]" />
                <span>
                  Tài khoản <strong>Thợ ảnh</strong> chỉ có quyền xem thông tin cơ bản. Chỉ{' '}
                  <strong>Quản trị viên</strong> mới được thay đổi bảng giá, tài khoản VietQR và
                  cấu hình tiệm.
                </span>
              </div>
            )}

            {/* Group 1: Cấu hình tiệm */}
            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-[#111827]">Cấu hình tiệm</h2>
              <div className="studio-card divide-y divide-[#E5E7EB] overflow-hidden">
                <SettingsMenuRow
                  icon={Store}
                  title="Thông tin tiệm"
                  subtitle="Tên, địa chỉ, giờ mở cửa"
                  onClick={() => setActiveSection('shop')}
                />
                <SettingsMenuRow
                  icon={Tag}
                  title="Quy cách & bảng giá"
                  subtitle="Kích thước, nền, số ảnh"
                  onClick={() => setActiveSection('specs')}
                />
                {isAdmin && (
                  <SettingsMenuRow
                    icon={QrCode}
                    title="Thanh toán VietQR"
                    subtitle="Ngân hàng và tài khoản"
                    onClick={() => setActiveSection('vietqr')}
                  />
                )}
                <SettingsMenuRow
                  icon={CalendarClock}
                  title="Quy định đơn hàng"
                  subtitle={`${settings.maxRevisions} lượt sửa · Giữ file ${settings.holdDays} ngày`}
                  onClick={() => setActiveSection('rules')}
                />
              </div>
            </section>

            {/* Group 2: Quản trị (Admin only per T5 spec) */}
            {isAdmin && (
              <section className="space-y-2.5">
                <h2 className="text-base font-bold text-[#111827]">Quản trị</h2>
                <div className="studio-card divide-y divide-[#E5E7EB] overflow-hidden">
                  <SettingsMenuRow
                    icon={Bell}
                    title="Thông báo"
                    subtitle="Telegram Bot"
                    onClick={() => setActiveSection('notifications')}
                  />
                  <SettingsMenuRow
                    icon={Users}
                    title="Tài khoản nhân viên"
                    subtitle="Quyền truy cập"
                    onClick={() => setActiveSection('staff')}
                  />
                </div>
              </section>
            )}

            {/* Profile & Logout card matching T5 */}
            {staff && (
              <div className="studio-card flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EBF7F4] text-sm font-extrabold text-[#0D7A6F]">
                    {initials}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#111827] sm:text-base">
                      {staff.displayName}
                    </p>
                    <p className="text-xs text-[#6B7280] sm:text-sm">
                      {staff.role === 'admin' ? 'Admin' : 'Thợ ảnh'} · @{staff.username}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 border-l border-[#E5E7EB] pl-4 text-sm font-bold text-rose-700 transition hover:text-rose-800"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            )}
          </>
        ) : (
          /* ================= SECTION EDITOR VIEW ================= */
          <div className="space-y-5">
            <button
              type="button"
              onClick={() => {
                if (!canLeave()) return;
                if (dirty) setSettings(savedSettings);
                setActiveSection(null);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0D7A6F] hover:text-[#0B665C]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Quay lại Cài đặt</span>
            </button>

            {dirty && <p role="status" className="rounded-xl bg-[#FFF7E6] px-3.5 py-2 text-sm font-semibold text-[#92400E]">Có thay đổi chưa lưu.</p>}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {/* 1. Thông tin tiệm */}
            {activeSection === 'shop' && (
              <form onSubmit={handleSaveSettings} className="studio-card space-y-4 p-5">
                <h1 className="text-xl font-extrabold text-[#111827]">Thông tin tiệm</h1>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Tên tiệm">
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={settings.shopName}
                      onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
                      className="studio-input disabled:bg-[#F9FAFB]"
                    />
                  </Field>
                  <Field label="Số điện thoại">
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={settings.phone}
                      onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                      className="studio-input disabled:bg-[#F9FAFB]"
                    />
                  </Field>
                  <Field label="Mô tả ngắn (tagline)" className="sm:col-span-2">
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={settings.tagline}
                      onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                      className="studio-input disabled:bg-[#F9FAFB]"
                    />
                  </Field>
                  <Field label="Địa chỉ tiệm" className="sm:col-span-2">
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={settings.address}
                      onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                      className="studio-input disabled:bg-[#F9FAFB]"
                    />
                  </Field>
                  <Field label="Giờ mở cửa">
                    <input
                      type="text"
                      disabled={!isAdmin}
                      value={settings.openHours}
                      onChange={(e) => setSettings({ ...settings, openHours: e.target.value })}
                      className="studio-input disabled:bg-[#F9FAFB]"
                    />
                  </Field>
                  <Field label="Đường dẫn Zalo">
                    <input
                      type="url"
                      disabled={!isAdmin}
                      value={settings.zaloUrl}
                      onChange={(e) => setSettings({ ...settings, zaloUrl: e.target.value })}
                      className="studio-input disabled:bg-[#F9FAFB]"
                    />
                  </Field>
                  <Field label="Link Facebook / Messenger">
                    <input
                      type="url"
                      maxLength={300}
                      disabled={!isAdmin}
                      value={settings.facebookUrl ?? ''}
                      onChange={(e) => setSettings({ ...settings, facebookUrl: e.target.value })}
                      placeholder="https://facebook.com/... hoặc https://m.me/..."
                      className="studio-input disabled:bg-[#F9FAFB]"
                    />
                  </Field>
                </div>
                {isAdmin && <SaveButton saving={saving} dirty={dirty} />}
              </form>
            )}

            {/* 2. Quy cách & bảng giá */}
            {activeSection === 'specs' && (
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div className="space-y-1">
                  <h1 className="text-xl font-extrabold text-[#111827]">Quy cách &amp; bảng giá</h1>
                  <p className="text-sm text-[#4B5563]">
                    Chỉnh giá chỉ áp dụng cho đơn mới; đơn đã tạo vẫn giữ nguyên giá đã chốt.
                  </p>
                </div>

                <div className="space-y-3">
                  {settings.photoSpecs.map((spec, idx) => (
                    <div key={spec.code} className="studio-card space-y-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-base font-bold text-[#111827]">{spec.label}</p>
                          <p className="text-xs text-[#6B7280]">
                            Mã: {spec.code} · {spec.widthMm}×{spec.heightMm} mm · Tỉ lệ{' '}
                            {spec.ratioWidth}:{spec.ratioHeight} · Cạnh ngắn ≥ {spec.minShortEdgePx}{' '}
                            px
                          </p>
                        </div>
                        <span className="rounded-full bg-[#EBF7F4] px-3 py-1 text-xs font-bold text-[#0D7A6F]">
                          {formatVnd(spec.unitPrice)} / vỉ
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Field label="Tên hiển thị">
                          <input
                            type="text"
                            disabled={!isAdmin}
                            value={spec.label}
                            onChange={(e) => updateSpec(idx, { label: e.target.value })}
                            className="studio-input py-2 text-sm disabled:bg-[#F9FAFB]"
                          />
                        </Field>
                        <Field label="Giá / vỉ (VND)">
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            disabled={!isAdmin}
                            value={spec.unitPrice}
                            onChange={(e) =>
                              updateSpec(idx, { unitPrice: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="studio-input py-2 text-sm disabled:bg-[#F9FAFB]"
                          />
                        </Field>
                        <Field label="Ảnh / vỉ">
                          <input
                            type="number"
                            min={1}
                            disabled={!isAdmin}
                            value={spec.photosPerSheet}
                            onChange={(e) =>
                              updateSpec(idx, {
                                photosPerSheet: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="studio-input py-2 text-sm disabled:bg-[#F9FAFB]"
                          />
                        </Field>
                        <Field label="Nền bắt buộc">
                          <select
                            disabled={!isAdmin}
                            value={spec.requiredBg ?? ''}
                            onChange={(e) =>
                              updateSpec(idx, {
                                requiredBg: (e.target.value || null) as BackgroundColor | null,
                              })
                            }
                            className="studio-input py-2 text-sm disabled:bg-[#F9FAFB]"
                          >
                            <option value="">Không ép</option>
                            <option value="WHITE">Bắt buộc Trắng</option>
                            <option value="BLUE">Bắt buộc Xanh</option>
                          </select>
                        </Field>
                      </div>
                    </div>
                  ))}
                </div>

                {isAdmin && <SaveButton saving={saving} dirty={dirty} />}
              </form>
            )}

            {/* 3. Thanh toán VietQR */}
            {activeSection === 'vietqr' && isAdmin && (
              <form onSubmit={handleSaveSettings} className="studio-card space-y-4 p-5">
                <h1 className="text-xl font-extrabold text-[#111827]">Thanh toán VietQR</h1>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Ngân hàng">
                    <select
                      value={settings.bankCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        const bank = VIETQR_BANKS.find((b) => b.code === code);
                        setSettings({
                          ...settings,
                          bankCode: code,
                          bankName: bank?.shortName || bank?.name || settings.bankName,
                        });
                      }}
                      className="studio-input"
                    >
                      {VIETQR_BANKS.map((bank) => (
                        <option key={bank.code} value={bank.code}>
                          {bank.shortName} — {bank.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Tên hiển thị ngân hàng">
                    <input
                      type="text"
                      value={settings.bankName}
                      onChange={(e) => setSettings({ ...settings, bankName: e.target.value })}
                      className="studio-input"
                    />
                  </Field>
                  <Field label="Số tài khoản nhận tiền">
                    <input
                      type="text"
                      value={settings.bankAccountNo}
                      onChange={(e) => setSettings({ ...settings, bankAccountNo: e.target.value })}
                      className="studio-input"
                    />
                  </Field>
                  <Field label="Tên chủ tài khoản (không dấu)">
                    <input
                      type="text"
                      value={settings.bankAccountName}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          bankAccountName: e.target.value.toUpperCase(),
                        })
                      }
                      className="studio-input uppercase"
                    />
                  </Field>
                </div>
                <SaveButton saving={saving} dirty={dirty} />
              </form>
            )}

            {/* 4. Quy định đơn hàng */}
            {activeSection === 'rules' && (
              <div className="space-y-4">
                <form onSubmit={handleSaveSettings} className="studio-card space-y-4 p-5">
                  <h1 className="text-xl font-extrabold text-[#111827]">Quy định đơn hàng</h1>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Field label="Số lượt sửa tối đa">
                      <input
                        type="number"
                        min={1}
                        max={10}
                        disabled={!isAdmin}
                        value={settings.maxRevisions}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            maxRevisions: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="studio-input disabled:bg-[#F9FAFB]"
                      />
                    </Field>
                    <Field label="Giữ file tại tiệm (ngày)">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        disabled={!isAdmin}
                        value={settings.holdDays}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            holdDays: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="studio-input disabled:bg-[#F9FAFB]"
                      />
                    </Field>
                    {isAdmin && (
                      <Field label="Dọn ảnh đơn xong sau (ngày)">
                        <input type="number" min={1} max={90} value={settings.cleanupCompletedAfterDays}
                          onChange={(e) => setSettings({ ...settings, cleanupCompletedAfterDays: Math.max(1, Number(e.target.value) || 1) })}
                          className="studio-input"
                        />
                      </Field>
                    )}
                  </div>
                  {isAdmin && <SaveButton saving={saving} dirty={dirty} />}
                </form>

                {isAdmin && (
                  <div className="studio-card flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <p className="text-sm font-bold text-[#111827]">Dọn ảnh thủ công (R2 Cleanup)</p>
                      <p className="text-xs text-[#6B7280]">
                        Đánh dấu hết hạn đơn quá hạn giữ file và xóa ảnh cũ khỏi R2.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={runningCleanup}
                      onClick={() => void handleRunCleanup()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#0D7A6F] bg-white px-4 py-2 text-sm font-bold text-[#0D7A6F] transition hover:bg-[#EBF7F4] disabled:opacity-50"
                    >
                      {runningCleanup ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span>Chạy dọn dẹp</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 5. Thông báo Telegram */}
            {activeSection === 'notifications' && isAdmin && (
              <div className="studio-card space-y-3 p-5">
                <h1 className="text-xl font-extrabold text-[#111827]">Thông báo Telegram Bot</h1>
                <p className="text-sm leading-relaxed text-[#4B5563]">
                  Để bảo mật, token Telegram không lưu hay hiển thị trong giao diện web. Hệ thống tự
                  động gửi thông báo (mã đơn + sự kiện) khi bạn cấu hình hai biến môi trường trên
                  Cloudflare Workers:
                </p>
                <div className="rounded-xl bg-[#FAF9F6] p-3.5 font-mono text-xs text-[#111827] border border-[#E5E7EB]">
                  <p>TELEGRAM_BOT_TOKEN=&lt;secret&gt;</p>
                  <p>TELEGRAM_CHAT_ID=&lt;chat_id&gt;</p>
                </div>
                <p className="text-xs text-[#6B7280]">
                  Khi chạy local chưa cấu hình Telegram, thông báo sẽ được ghi ra console của API
                  Worker (`ConsoleNotificationProvider`).
                </p>
              </div>
            )}

            {/* 6. Tài khoản nhân viên (read-only summary per 07-ui-design.md) */}
            {activeSection === 'staff' && isAdmin && staff && (
              <div className="studio-card space-y-4 p-5">
                <h1 className="text-xl font-extrabold text-[#111827]">Tài khoản nhân viên</h1>
                <div className="flex items-center gap-3 rounded-xl border border-[#0D7A6F]/25 bg-[#EBF7F4] p-3.5">
                  <ShieldCheck className="h-5 w-5 text-[#0D7A6F]" />
                  <div>
                    <p className="text-sm font-bold text-[#111827]">
                      {staff.displayName} (@{staff.username})
                    </p>
                    <p className="text-xs text-[#0B5D54]">
                      Quyền hiện tại: Quản trị viên (Toàn quyền duyệt ảnh, đối soát &amp; cài đặt)
                    </p>
                  </div>
                </div>
                <p className="text-sm text-[#4B5563]">
                  Phiên bản đợt đầu hỗ trợ quản lý tài khoản nhân viên qua script seed / CLI D1 để
                  tránh lộ thông tin quản trị. Tài khoản <strong>Thợ ảnh</strong> (`photographer`)
                  được duyệt ảnh, xác nhận thanh toán, tải file in và giao ảnh, nhưng không thể sửa
                  giá hay số tài khoản nhận tiền.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </StaffLayout>
  );
}

function SettingsMenuRow({
  icon: Icon,
  title,
  subtitle,
  onClick,
}: {
  icon: typeof Store;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition hover:bg-[#FAF9F6]"
    >
      <div className="flex items-center gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAF9F6] text-[#111827]">
          <Icon className="h-5 w-5" />
        </span>
        <div>
          <p className="text-base font-bold text-[#111827]">{title}</p>
          <p className="text-xs text-[#6B7280] sm:text-sm">{subtitle}</p>
        </div>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 text-[#6B7280]" />
    </button>
  );
}

function Field({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block space-y-1.5 ${className}`}>
      <span className="block text-xs font-bold text-[#374151]">{label}</span>
      {children}
    </label>
  );
}

function SaveButton({ saving, dirty }: { saving: boolean; dirty: boolean }) {
  return (
    <div className="pt-2">
      <button
        type="submit"
        disabled={saving || !dirty}
        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D7A6F] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0B665C] disabled:opacity-60"
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        <span>{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
      </button>
    </div>
  );
}
