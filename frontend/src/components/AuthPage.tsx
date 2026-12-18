import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Eye, EyeOff, Moon, Sun } from "lucide-react";

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: string;
}

interface AuthPageProps {
  staticMode: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onBackHome: () => void;
  onAuthSuccess: (user: AuthUser, token: string) => void;
}

/** Warm architectural split-screen Login / Register page (inspired by Claude / Notion). */
export function AuthPage({
  staticMode,
  theme,
  onToggleTheme,
  onBackHome,
  onAuthSuccess,
}: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const emailClean = email.trim().toLowerCase();
    if (!emailClean.includes("@")) {
      setError("请输入有效的电子邮箱地址。");
      return;
    }
    if (password.length < 6) {
      setError("密码长度需不少于 6 位。");
      return;
    }

    setSubmitting(true);
    try {
      if (staticMode) {
        // Seamless demo login on GitHub Pages static host
        const displayName =
          mode === "register" && name.trim()
            ? name.trim()
            : emailClean.split("@")[0];
        onAuthSuccess(
          {
            id: 1001,
            email: emailClean,
            name: displayName,
            role: "在线体验账号",
          },
          "static-demo-token"
        );
        return;
      }

      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body =
        mode === "login"
          ? { email: emailClean, password }
          : { email: emailClean, password, name: name.trim() };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "登录失败，请检查输入信息。");
      }
      onAuthSuccess(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setSubmitting(true);
    try {
      if (staticMode) {
        onAuthSuccess(
          {
            id: 1,
            email: "demo@omnicim.studio",
            name: "访客建筑师",
            role: "演示体验账号",
          },
          "static-demo-token"
        );
        return;
      }
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "体验登录失败");
      onAuthSuccess(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Editorial Panel */}
      <div className="relative hidden flex-col justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 lg:col-span-5 lg:flex xl:p-14">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-xs font-bold text-white">
              OC
            </span>
            <span className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              OmniCIM
            </span>
          </button>
        </div>

        {/* Minimalist Warm Architectural Sun-Path SVG Artwork */}
        <div className="my-8 space-y-6">
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <svg viewBox="0 0 360 220" className="w-full h-auto">
              {/* Sun arc */}
              <path
                d="M 30 165 Q 180 20 330 165"
                fill="none"
                stroke="var(--accent-ochre)"
                strokeDasharray="4,5"
                strokeWidth="1.5"
              />
              <circle cx="255" cy="72" r="16" fill="var(--accent-primary)" opacity="0.18" />
              <circle cx="255" cy="72" r="8" fill="var(--accent-primary)" />
              {/* Sun rays */}
              <line x1="245" y1="84" x2="175" y2="140" stroke="var(--accent-primary)" strokeWidth="1" strokeDasharray="3,3" opacity="0.65" />
              <line x1="252" y1="88" x2="210" y2="155" stroke="var(--accent-primary)" strokeWidth="1" strokeDasharray="3,3" opacity="0.45" />
              {/* Ground line */}
              <line x1="20" y1="185" x2="340" y2="185" stroke="var(--border-strong)" strokeWidth="1.4" />
              {/* Neighbor high building */}
              <rect x="48" y="92" width="54" height="93" rx="3" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="1.3" />
              {/* Target green building */}
              <rect x="132" y="108" width="96" height="77" rx="3" fill="rgba(61,115,86,0.16)" stroke="var(--accent-sage)" strokeWidth="1.8" />
              {/* Window grid on target building */}
              {[124, 146, 168].map((y) =>
                [146, 174, 202].map((x) => (
                  <rect key={`${x}-${y}`} x={x} y={y} width="14" height="10" rx="1.5" fill="var(--bg-surface)" stroke="var(--accent-sage)" strokeWidth="1" />
                ))
              )}
              {/* Right low building */}
              <rect x="254" y="132" width="56" height="53" rx="3" fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth="1.3" />
            </svg>
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-bold leading-snug text-[var(--text-primary)]">
              建筑、场地与数学优化，
              <br />
              回到同一个安静的工作台
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              整合 Revit 图纸解析、QGIS 日照遮挡分析与 MATLAB 多目标求解，为每一次绿色建筑改造提供真实可溯源的数据依据。
            </p>
          </div>
        </div>

        <div className="text-xs text-[var(--text-muted)]">
          OmniCIM Studio · BIM × GIS × MATLAB
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-7">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回首页
          </button>

          <button
            type="button"
            aria-label="切换深浅主题"
            onClick={onToggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          className="mx-auto my-10 w-full max-w-[400px] space-y-6"
        >
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {mode === "login" ? "欢迎回到 OmniCIM" : "创建你的工作台账号"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {mode === "login"
                ? "登录以管理建筑节能项目、上传图纸并导出 Revit 参数"
                : "几秒钟即可开通本地工作台账号，保存你的建筑项目记录"}
            </p>
          </div>

          {/* Login / Register Toggle */}
          <div className="grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded-lg py-2 cursor-pointer transition-colors ${
                mode === "login"
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              账号登录
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`rounded-lg py-2 cursor-pointer transition-colors ${
                mode === "register"
                  ? "bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              注册新账号
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                  姓名或昵称
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：林工"
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-secondary)]">
                工作邮箱
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@studio.com"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                密码
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPwd ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位字符"
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 pr-10 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="切换密码可见性"
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-[var(--accent-brick)]/40 bg-[var(--accent-brick)]/10 px-3.5 py-2 text-xs text-[var(--accent-brick)]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-warm-primary w-full rounded-xl py-3 text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "请稍候..." : mode === "login" ? "登录进入工作台" : "注册并进入工作台"}
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-[var(--border-subtle)]" />
            <span className="mx-3 shrink-0 text-[11px] text-[var(--text-muted)]">或直接体验</span>
            <div className="flex-grow border-t border-[var(--border-subtle)]" />
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleDemoLogin}
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] cursor-pointer transition-colors"
          >
            免注册 · 使用演示账号一键进入（访客 / 面试官推荐）
          </button>

          <p className="text-center text-[11px] text-[var(--text-muted)]">
            {staticMode
              ? "在线演示模式：任意邮箱或演示按钮均可即刻进入体验"
              : "内置演示账号：demo@omnicim.studio / omnicim2026"}
          </p>
        </motion.div>

        <div className="text-center text-[11px] text-[var(--text-muted)]">
          登录即表示你在当前浏览器会话中启用个人项目记录
        </div>
      </div>
    </div>
  );
}
