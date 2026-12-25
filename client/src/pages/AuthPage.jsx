import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import toast from "react-hot-toast";

const AuthPage = () => {
  const navigate = useNavigate();
  // Modes: "login" | "signup" | "forgot" | "reset"
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);

  const backendUrl =
    import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

  const saveSessionAndRedirect = (data) => {
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    toast.success(`Welcome, ${data.user.name}!`);
    navigate("/");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    const toastId = toast.loading("Connecting to server...");

    try {
      if (mode === "login" || mode === "signup") {
        const endpoint =
          mode === "login" ? "/api/auth/login" : "/api/auth/signup";
        const body =
          mode === "login" ? { email, password } : { name, email, password };

        const res = await fetch(`${backendUrl}${endpoint}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Authentication failed");
        toast.dismiss(toastId);
        saveSessionAndRedirect(data);
      } else if (mode === "forgot") {
        const res = await fetch(`${backendUrl}/api/auth/forgot-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to send OTP");
        toast.dismiss(toastId);
        toast.success(data.message);
        setMode("reset");
      } else if (mode === "reset") {
        const res = await fetch(`${backendUrl}/api/auth/reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, otp, newPassword: password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Reset failed");
        toast.dismiss(toastId);
        toast.success(data.message);
        setPassword("");
        setMode("login");
      }
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(err.message || "Server unreachable, please try again");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    setLoading(true);
    const toastId = toast.loading("Signing in with Google...");
    try {
      const res = await fetch(`${backendUrl}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential: credentialResponse.credential }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Google login failed");
      toast.dismiss(toastId);
      saveSessionAndRedirect(data);
    } catch (err) {
      toast.dismiss(toastId);
      toast.error(err.message || "Google login failed, try Email login");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent px-4 py-8 text-white">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl backdrop-blur-md sm:p-8">
        {/* Brand Header with Custom Circular Logo */}
        <div className="mb-6 flex items-center justify-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full ring-1 ring-indigo-500/30">
            <img
              src="/hero.png"
              alt="CodeSync Live"
              className="h-full w-full scale-135 object-cover"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">CodeSync Live</h1>
        </div>

        <p className="mb-6 text-center text-xs text-slate-400 sm:text-sm">
          {mode === "login" && "Sign in to join collaborative coding rooms"}
          {mode === "signup" && "Create your developer account"}
          {mode === "forgot" && "Enter your email to receive a 6-digit OTP"}
          {mode === "reset" && "Enter the OTP and set a new password"}
        </p>

        {/* Google OAuth Button (Mobile-friendly width & FedCM disabled for mobile browsers) */}
        {(mode === "login" || mode === "signup") && (
          <>
            <div className="flex justify-center overflow-hidden">
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={() =>
                  toast.error(
                    "Google Sign-In blocked on this browser, use Email",
                  )
                }
                use_fedcm_for_prompt={false}
                theme="filled_black"
                shape="pill"
                width="280"
              />
            </div>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
              <div className="h-px flex-1 bg-slate-800" />
              <span>OR CONTINUE WITH EMAIL</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Abhishek"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Email Address
            </label>
            <input
              type="email"
              required
              disabled={mode === "reset"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-60"
            />
          </div>

          {mode === "reset" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                6-Digit OTP
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="123456"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 font-mono text-sm tracking-widest text-white outline-none focus:border-indigo-500"
              />
            </div>
          )}

          {mode !== "forgot" && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">
                  {mode === "reset" ? "New Password" : "Password"}
                </label>
                {mode === "login" && (
                  <button
                    type="button"
                    onClick={() => setMode("forgot")}
                    className="text-xs text-indigo-400 hover:text-indigo-300"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Sign In"
                : mode === "signup"
                  ? "Create Account"
                  : mode === "forgot"
                    ? "Send Reset OTP"
                    : "Reset Password"}
          </button>
        </form>

        {/* Bottom Mode Switcher */}
        <div className="mt-5 text-center text-xs text-slate-400">
          {mode === "login" ? (
            <>
              Don&apos;t have an account?{" "}
              <button
                onClick={() => setMode("signup")}
                className="font-semibold text-indigo-400 hover:underline"
              >
                Sign Up
              </button>
            </>
          ) : (
            <>
              Back to{" "}
              <button
                onClick={() => setMode("login")}
                className="font-semibold text-indigo-400 hover:underline"
              >
                Sign In
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthPage;
