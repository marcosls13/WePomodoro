import { useEffect, useState } from "react";
import { api, post, errMsg } from "../api";
import FormWrapper from "../components/FormWrapper";
import { FormHeader } from "../components/FormHeader";
import ApiKeys from "../components/ApiKeys";
import { PasswordField } from "../components/PasswordField";
import { InputField } from "../components/InputField";

export default function SecurityPanel() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    api<{ enabled: boolean }>("/auth/2fa")
      .then((r) => {
        setEnabled(r.enabled);
      })
      .catch((err: unknown) => {
        setMessage(errMsg(err));
      });
  }, []);

  if (enabled === null)
    return <p className="text-gray-500">{message || "Loading..."}</p>;

  const action = enabled ? "disable" : "enable";

  const requestCode = async () => {
    setMessage("");
    try {
      await post(`/auth/2fa/${action}/request`, { password });
      setCodeSent(true);
      setMessage("We have sent you a code by email.");
    } catch (err) {
      setMessage(errMsg(err));
    }
  };

  const confirm = async () => {
    setMessage("");
    try {
      await post(`/auth/2fa/${action}`, { password, code });
      setEnabled(!enabled);
      setCodeSent(false);
      setCode("");
      setPassword("");
      setMessage(
        enabled
          ? "Two-factor authentication disabled."
          : "Two-factor authentication enabled.",
      );
    } catch (err) {
      setMessage(errMsg(err));
    }
  };

  const input =
    "w-full px-4 py-3 border-2 border-black dark:border-slate-700 rounded-2xl text-sm focus:outline-none focus:border-red-600 dark:bg-slate-900 dark:text-white";

  return (
    <FormWrapper>
      <FormHeader
        title="Two-Factor Authentication"
        subtitle={`2FA: ${enabled ? "active" : "inactive"}`}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
        }}
        className="flex flex-col w-full gap-4 mt-4"
      >
        <PasswordField
          id="password"
          label="Password"
          placeholder="Your password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
          }}
        />

        {codeSent && (
          <InputField
            id="code"
            label="Code"
            type="text"
            placeholder="6 digit code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
            }}
            className={input}
          />
        )}

        <div className="flex gap-3">
          <button
            type="submit"
            onClick={() => void (codeSent ? confirm() : requestCode())}
            className="px-4 py-2 rounded-full bg-red-600 text-white text-sm font-semibold hover:bg-red-700 cursor-pointer"
          >
            {codeSent ? "Confirm" : enabled ? "Disable" : "Enable"}
          </button>
        </div>

        {message && (
          <p className="text-sm text-gray-700 dark:text-gray-300">{message}</p>
        )}
      </form>
      <div className="mt-8 w-full">
        <ApiKeys />
      </div>
    </FormWrapper>
  );
}
