import { useEffect, useState } from "react";
import { api, post, errMsg } from "../api";

interface ApiKey {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

// Keys for scripts (sent as the X-API-Key header). The full key is shown only
// once, right after it is created.
export default function ApiKeys() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState("");
  const [message, setMessage] = useState("");

  const load = () =>
    api<ApiKey[]>("/users/me/api-keys")
      .then(setKeys)
      .catch((err: unknown) => {
        setMessage(errMsg(err));
      });

  useEffect(() => {
    void load();
  }, []);

  const create = async () => {
    setMessage("");
    try {
      const made = await post<{ key: string }>("/users/me/api-keys", { name });
      setCreated(made.key);
      setName("");
      await load();
    } catch (err) {
      setMessage(errMsg(err));
    }
  };

  const revoke = async (id: string) => {
    setMessage("");
    try {
      await api(`/users/me/api-keys/${id}`, { method: "DELETE" });
      setCreated("");
      await load();
    } catch (err) {
      setMessage(errMsg(err));
    }
  };

  return (
    <div className="flex w-full flex-col gap-3 dark:text-white">
      <h2 className="text-lg font-bold">API keys</h2>
      <p className="text-sm text-gray-600 dark:text-gray-300">
        Use a key from a script with the <code>X-API-Key</code> header. It can't
        change your account or reach admin routes.
      </p>

      {created && (
        <p className="break-all rounded-2xl border-2 border-black p-3 text-sm dark:border-slate-700">
          Copy it now, it won't be shown again:
          <br />
          <code>{created}</code>
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {keys.map((k) => (
          <li
            key={k.id}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span>
              {k.name}
              <span className="block text-xs text-gray-500">
                created {new Date(k.createdAt).toLocaleDateString()}, last used{" "}
                {k.lastUsedAt
                  ? new Date(k.lastUsedAt).toLocaleDateString()
                  : "never"}
              </span>
            </span>
            <button
              onClick={() => void revoke(k.id)}
              className="cursor-pointer rounded-full border-2 border-black px-3 py-1 text-xs font-semibold dark:border-slate-700"
            >
              Revoke
            </button>
          </li>
        ))}
      </ul>

      <div className="flex gap-3">
        <input
          type="text"
          placeholder="Key name"
          maxLength={50}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          className="w-full rounded-2xl border-2 border-black px-4 py-2 text-sm focus:border-red-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
        />
        <button
          onClick={() => void create()}
          disabled={!name.trim()}
          className="cursor-pointer rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
        >
          Create
        </button>
      </div>

      {message && (
        <p className="text-sm text-gray-700 dark:text-gray-300">{message}</p>
      )}
    </div>
  );
}
