interface StatCardProps {
  title: string;
  value: string | number;
  unit: string;
  subtitle: string;
  valueClassName?: string;
}

export default function StatCard({
  title,
  value,
  unit,
  subtitle,
  valueClassName = "text-gray-900 dark:text-white",
}: StatCardProps) {
  return (
    <div className="flex flex-col p-6 bg-gray-50 dark:bg-slate-950/50 border border-gray-200/60 dark:border-slate-800 rounded-2xl shadow-sm">
      <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
        {title}
      </span>
      <div className="flex items-baseline gap-2">
        <span className={`text-4xl font-extrabold font-mono ${valueClassName}`}>
          {value}
        </span>
        <span className="text-sm font-medium text-gray-500">{unit}</span>
      </div>
      <p className="text-xs text-gray-400 mt-4">{subtitle}</p>
    </div>
  );
}
