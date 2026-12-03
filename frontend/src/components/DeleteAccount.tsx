import { useState } from "react";
import { useNavigate } from "react-router";
import { api, errMsg } from "../api";
import { useAuthStore } from "../authStore";

// Accounts with a password must type it; OAuth-only accounts just confirm.
export default function DeleteAccount({
  hasPassword,
}: {
  hasPassword: boolean;
}) {
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const close = () => {
    setOpen(false);
    setPassword("");
    setError("");
  };

  const confirm = async () => {
    setError("");
    try {
      await api("/users/me", {
        method: "DELETE",
        body: JSON.stringify({ password }),
      });
      logout();
      void navigate("/");
    } catch (err) {
      setError(errMsg(err));
    }
  };

  return (
    <>
      <button
        onClick={() => {
          setOpen(true);
        }}
        className="px-5 py-2.5 rounded-full border border-red-600 text-red-600 text-sm font-semibold hover:bg-red-50 transition-colors cursor-pointer dark:hover:bg-slate-800"
      >
        Borrar cuenta
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800"
          >
            <div>
              <h2
                id="delete-account-title"
                className="font-bold text-gray-900 dark:text-white"
              >
                ¿Borrar tu cuenta?
              </h2>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                Se borrará para siempre, con tus amigos y estadísticas. No se
                puede deshacer.
              </p>
            </div>
            {hasPassword && (
              <input
                type="password"
                placeholder="Tu contraseña"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
                className="w-full rounded-2xl border-2 border-black px-4 py-3 text-sm focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                onClick={close}
                className="px-4 py-2 rounded-full text-sm font-semibold text-gray-600 hover:bg-gray-100 cursor-pointer dark:text-gray-300 dark:hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                onClick={() => void confirm()}
                className="px-4 py-2 rounded-full bg-red-600 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                Borrar cuenta
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
