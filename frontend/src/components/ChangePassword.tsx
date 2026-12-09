import { useState } from "react";
import { api, errMsg } from "../api";
import FormWrapper from "./FormWrapper";
import { FormHeader } from "./FormHeader";
import { PasswordField } from "./PasswordField";

export default function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  const submit = async () => {
    const fail = (text: string) => {
      setFailed(true);
      setMessage(text);
    };
    if (next.length < 8 || next.length > 128) {
      fail("The new password must be 8–128 characters.");
      return;
    }
    if (next !== repeat) {
      fail("The new passwords do not match.");
      return;
    }
    try {
      await api("/users/me", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword: current, password: next }),
      });
      setCurrent("");
      setNext("");
      setRepeat("");
      setFailed(false);
      setMessage("Password changed. Your other devices were logged out.");
    } catch (err) {
      fail(errMsg(err));
    }
  };

  return (
    <FormWrapper>
      <div className="border-b border-gray-100 dark:border-slate-800">
        <FormHeader
          title="Change Password"
          subtitle="Update your account details"
        />
      </div>

      <form
        className="flex flex-col w-full gap-4 mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <PasswordField
          id="current-password"
          label="Current password"
          required
          value={current}
          placeholder="Enter your current password"
          onChange={(e) => {
            setCurrent(e.target.value);
          }}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <PasswordField
            id="new-password"
            label="New password"
            required
            value={next}
            placeholder="New password"
            onChange={(e) => {
              setNext(e.target.value);
            }}
          />
          <PasswordField
            id="repeat-password"
            label="Confirm password"
            required
            value={repeat}
            placeholder="Confirm password"
            onChange={(e) => {
              setRepeat(e.target.value);
            }}
          />
        </div>

        {message && (
          <p
            className={`text-xs font-medium ${
              failed
                ? "text-red-600 dark:text-red-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {message}
          </p>
        )}

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Update password
          </button>
        </div>
      </form>
    </FormWrapper>
  );
}
