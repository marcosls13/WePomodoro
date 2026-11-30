import { useEffect, useState } from "react";
import { useProfileStore } from "../store/profileStore";
import ActivityBoard from "../components/ActivityBoard";
import TwoFactorAuthForm from "../components/TwoFactorAuthForm";
import ChangePasswordSection from "../components/ChangePasswordSection";

export default function Profile() {
  const user = useProfileStore((state) => state.user);
  const updateUsername = useProfileStore((state) => state.updateUsername);

  const currentUsername = user?.username ?? user?.name ?? "";
  const [usernameDraft, setUsernameDraft] = useState(currentUsername);
  const [submitState, setSubmitState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setUsernameDraft(currentUsername);
  }, [currentUsername]);

  if (!user)
    return (
      <div className="animate-pulse text-gray-500 p-8">Cargando perfil...</div>
    );

  const handleUsernameSubmit = async (e: React.FormEvent) => {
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
      setSubmitState("saved");
    } catch {
      setSubmitState("error");
      setErrorMessage("No se pudo actualizar el username.");
    }
  };

  const isUnchanged = usernameDraft.trim() === currentUsername;

  return (
    <div className="max-w-4xl mx-auto space-y-8 my-4">
      <section className="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-sm flex flex-col gap-6 transition-colors">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-6">
            <div className="relative w-24 h-24 rounded-full bg-gray-100 dark:bg-slate-800 border-2 border-gray-200 dark:border-slate-700 overflow-hidden flex-shrink-0 shadow-inner">
              <img
                src={user.avatarUrl || "/default-avatar.png"}
                alt={`Avatar de ${user.name}`}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                Información de Perfil
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Login:{" "}
                <span className="font-mono bg-gray-100 dark:bg-slate-700 px-2 py-0.5 rounded text-xs">
                  {user.login_42}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => console.log("Abrir selector de foto")}
            className="px-5 py-2.5 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-800 dark:text-gray-200 text-sm font-semibold rounded-full transition-colors cursor-pointer border border-gray-200 dark:border-slate-700"
          >
            Change Profile Picture
          </button>
        </div>

        <form
          onSubmit={handleUsernameSubmit}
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
                setUsernameDraft(e.target.value);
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

      <ActivityBoard />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TwoFactorAuthForm />
        <ChangePasswordSection
          onSubmitPassword={async ({ currentPassword, newPassword }) => {
            // Conecta aquí tu endpoint de cambio de contraseña (ej. PATCH /auth/password)
            void currentPassword;
            void newPassword;
          }}
        />
      </div>
    </div>
  );
}
