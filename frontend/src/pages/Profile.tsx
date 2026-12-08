import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useProfileStore } from "../store/profileStore";
import { useAuthStore } from "../authStore";
import { api, post, errMsg } from "../api";
import ActivityBoard from "../components/ActivityBoard";
import SecurityPanel from "./SecurityPanel";
import ConfirmEmailButton from "../components/ConfirmEmailButton";
import AdminPanel from "../components/AdminPanel";
import ChangePassword from "../components/ChangePassword";
import DeleteAccount from "../components/DeleteAccount";
import Footer from "../components/Footer";

// Same limit as the backend (users.service.ts avatarMaxBytes).
const AVATAR_MAX_BYTES = 512 * 1024;

export default function Profile() {
  const navigate = useNavigate();
  const user = useProfileStore((s) => s.user);
  const avatarVersion = useProfileStore((s) => s.avatarVersion);
  const fetchUser = useProfileStore((s) => s.fetchUser);
  const updateUsername = useProfileStore((s) => s.updateUsername);
  const bumpAvatar = useProfileStore((s) => s.bumpAvatar);
  const logout = useAuthStore((s) => s.logout);

  const currentUsername = user?.username ?? "";
  const [usernameInput, setUsernameInput] = useState<string | null>(null);
  const usernameDraft = usernameInput ?? currentUsername;
  const [submitState, setSubmitState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  useEffect(() => {
    void fetchUser();
  }, [fetchUser]);

  const handleUsernameSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    const trimmed = usernameDraft.trim();

    if (!trimmed) {
      setSubmitState("error");
      setErrorMessage("El username no puede estar vacío.");
      return;
    }

    if (trimmed === currentUsername) {
      setSubmitState("idle");
      setErrorMessage(null);
      return;
    }

    setSubmitState("saving");
    setErrorMessage(null);

    try {
      await updateUsername(trimmed);
      setUsernameInput(null);
      setSubmitState("saved");
    } catch (err) {
      setSubmitState("error");
      setErrorMessage(errMsg(err));
    }
  };

  const handleAvatar = async (file: File) => {
    setAvatarError(null);
    if (file.size > AVATAR_MAX_BYTES) {
      setAvatarError("That image is too large. The maximum size is 512 KB.");
      return;
    }
    try {
      await api("/users/me/avatar", {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      bumpAvatar();
    } catch (err) {
      setAvatarError(errMsg(err));
    }
  };

  const handleLogout = async () => {
    try {
      await post("/auth/logout");
    } finally {
      logout();
      void navigate("/");
    }
  };

  if (!user)
    return (
      <div className="animate-pulse text-gray-500 p-8">Cargando perfil...</div>
    );

  const isUnchanged = usernameDraft.trim() === currentUsername;

  return (
    <div className="max-w-4xl mx-auto space-y-8 my-4">
      <section className="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-sm flex flex-col gap-6 transition-colors">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-6">
            <div className="relative w-24 h-24 rounded-full bg-gray-100 dark:bg-slate-800 border-2 border-gray-200 dark:border-slate-700 overflow-hidden flex-shrink-0 shadow-inner">
              <img
                src={`/api/users/${String(user.id)}/avatar?v=${String(avatarVersion)}`}
                alt={`Avatar de ${user.username}`}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                Información de Perfil
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {user.email}
                </p>
                {user.emailVerifiedAt && (
                  <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Email verified
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <label className="px-5 py-2.5 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-800 dark:text-gray-200 text-sm font-semibold rounded-full transition-colors cursor-pointer border border-gray-200 dark:border-slate-700">
              Change Profile Picture
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // Let the same file be chosen again after an error.
                  e.target.value = "";
                  if (file) void handleAvatar(file);
                }}
              />
            </label>
            {avatarError && (
              <p className="max-w-[16rem] text-xs font-medium text-red-600 dark:text-red-400 sm:text-right">
                {avatarError}
              </p>
            )}
          </div>
        </div>

        <form
          onSubmit={(e) => void handleUsernameSubmit(e)}
          className="pt-5 border-t border-gray-100 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-end gap-3"
        >
          <div className="flex-grow max-w-sm">
            <label
              htmlFor="username-input"
              className="block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5"
            >
              Username
            </label>
            <input
              id="username-input"
              type="text"
              value={usernameDraft}
              onChange={(e) => {
                setUsernameInput(e.target.value);
                if (submitState !== "idle") setSubmitState("idle");
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Nuevo username"
              className="w-full px-4 py-2.5 rounded-full border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 text-sm font-mono text-gray-900 dark:text-white focus:outline-none focus:border-red-600 transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={submitState === "saving" || isUnchanged}
            className="px-6 py-2.5 rounded-full bg-gray-900 hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer dark:bg-red-600 dark:hover:bg-red-500"
          >
            {submitState === "saving" ? "Guardando..." : "Update username"}
          </button>

          {submitState === "saved" && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 sm:pb-2.5">
              Username actualizado
            </span>
          )}
          {errorMessage && (
            <span className="text-xs font-medium text-red-600 dark:text-red-400 sm:pb-2.5">
              {errorMessage}
            </span>
          )}
        </form>
      </section>

      <ConfirmEmailButton
        email={user.email}
        isVerified={Boolean(user.emailVerifiedAt)}
        onVerified={() => void fetchUser()}
      />

      <ActivityBoard />

      {user.hasPassword && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SecurityPanel />
          <ChangePassword />
        </div>
      )}

      {user.role === "ADMIN" && <AdminPanel />}

      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => void handleLogout()}
          className="px-5 py-2.5 rounded-full bg-gray-900 text-white text-sm font-semibold hover:bg-gray-700 transition-colors cursor-pointer dark:bg-slate-800"
        >
          Cerrar sesión
        </button>
        <DeleteAccount hasPassword={user.hasPassword} />
      </div>
      <Footer />
    </div>
  );
}
