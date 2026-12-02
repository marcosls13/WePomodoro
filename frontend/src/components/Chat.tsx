import { useSyncExternalStore, useState, type SubmitEvent } from "react";
import { socket } from "../socket";
import { request, subscribeRoom, getRoomSnapshot } from "../roomClient";
import { errMsg } from "../api";

export default function Chat() {
  const room = useSyncExternalStore(subscribeRoom, getRoomSnapshot);
  const messages = room?.messages ?? [];
  const [inputText, setInputText] = useState("");
  const [error, setError] = useState("");
  const handleSendMessage = (event: SubmitEvent) => {
    event.preventDefault();
    const value = inputText.trim();
    if (!value) return;
    setError("");
    void request((ack) => socket.emit("chat:message", value, ack)).then(
      () => {
        setInputText("");
      },
      (err: unknown) => {
        setError(errMsg(err));
      },
    );
  };

  return (
    <div className="flex flex-col h-full p-4 bg-white rounded-3xl shadow-md border border-gray-100 dark:bg-slate-800">
      <div className="pb-4 mb-4">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">
          Room Chat
        </h3>
      </div>

      <div className="flex-grow overflow-y-auto space-y-4 pr-2 mb-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.senderId === socket.id ? "items-end" : "items-start"}`}
          >
            <span className="text-[10px] text-gray-400 mb-1 px-1">
              {msg.sender}
            </span>
            <div
              className={`max-w-[80%] p-3.5 rounded-2xl text-sm ${
                msg.senderId === socket.id
                  ? "bg-red-600 text-white rounded-br-none"
                  : "bg-gray-100 text-gray-800 rounded-bl-none"
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <form
        onSubmit={handleSendMessage}
        className="flex min-w-0 w-full gap-2 pt-2 border-t border-gray-100 dark:border-slate-700"
      >
        <input
          type="text"
          maxLength={500}
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
          }}
          placeholder="Escribe un mensaje..."
          className="min-w-0 flex-1 bg-gray-50 border border-gray-200 rounded-full px-4 py-2.5 text-sm focus:outline-none focus:border-red-500 transition-colors"
        />
        <button
          type="submit"
          className="shrink-0 bg-red-600 text-white px-5 py-2.5 rounded-full text-sm font-semibold hover:bg-red-700 transition-colors cursor-pointer"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
