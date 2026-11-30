import { useState } from "react";
import { useProfileStore } from "../store/profileStore";
import { InputField } from "../components/InputField";
import ActivityBoard from "../components/ActivityBoard";
import TwoFactorAuthForm from "../components/TwoFactorAuthForm";
import ConfirmEmailButton from "../components/ConfirmEmailButton";
import ChangePasswordSection from "../components/ChangePasswordSection";

export default function Profile() {
  const user = useProfileStore((state) => state.user);
  const updateUsername = useProfileStore((state) => state.updateUsername);

  if (!user)
    return (
      <div className="animate-pulse text-gray-500 p-8">Cargando perfil...</div>
    );

  return (
    <div className="max-w-4xl mx-auto space-y-8 my-4">
      <section className="bg-white dark:bg-slate-800 p-8 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6 transition-colors">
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
              Login 42:{" "}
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
