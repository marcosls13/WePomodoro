import { useEffect, useState } from "react";
import { api } from "../api";
import StatCard from "./StatCard";

interface Stats {
  focusedSeconds: number;
  wins: number;
  losses: number;
}

export default function ActivityBoard() {
  const [raw, setRaw] = useState<Stats | null>(null);

  useEffect(() => {
    api<Stats>("/users/me/stats").then(setRaw, () => {
      setRaw(null);
    });
  }, []);

  const stats = {
    studyHours: raw ? Math.round((raw.focusedSeconds / 3600) * 10) / 10 : 0,
    wins: raw?.wins ?? 0,
    losses: raw?.losses ?? 0,
  };

  return (
    <div className="flex flex-col w-full bg-white/90 dark:bg-slate-800 backdrop-blur-xl p-8 rounded-3xl shadow-xl border border-gray-100 dark:border-slate-800 transition-colors">
      <div className="pb-6 mb-6 border-b border-gray-100 dark:border-slate-800">
        <h3 className="text-xl font-bold text-gray-900 dark:text-white">
          Activity Board
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          Your progress in the room
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Hours studied"
          value={stats.studyHours}
          unit="hours"
          subtitle="Deepwork sessions"
        />
        <StatCard
          title="Minigame wins"
          value={stats.wins}
          unit="wins"
          subtitle="Accumulated during rest time"
          valueClassName="text-red-600 dark:text-red-500"
        />
        <StatCard
          title="Minigame losses"
          value={stats.losses}
          unit="losses"
          subtitle="Accumulated during rest time"
        />
      </div>
    </div>
  );
}
