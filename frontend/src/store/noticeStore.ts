import { create } from "zustand";

interface NoticeState {
  ejected: "guest" | "user" | null;
  showEjected: (kind: "guest" | "user") => void;
  clear: () => void;
}

export const useNoticeStore = create<NoticeState>((set) => ({
  ejected: null,
  showEjected: (kind) => {
    set({ ejected: kind });
  },
  clear: () => {
    set({ ejected: null });
  },
}));
