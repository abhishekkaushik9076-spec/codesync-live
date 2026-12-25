import React from "react";

const avatarGradients = [
  "from-indigo-500 to-purple-600",
  "from-emerald-500 to-teal-600",
  "from-amber-500 to-orange-600",
  "from-sky-500 to-blue-600",
  "from-rose-500 to-pink-600",
];

const ClientAvatar = ({ username }) => {
  const initials = username
    ? username
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "U";

  const colorIndex = username
    ? username.charCodeAt(0) % avatarGradients.length
    : 0;

  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 transition hover:border-slate-700">
      <div className="flex items-center gap-2.5 overflow-hidden">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${avatarGradients[colorIndex]} text-xs font-bold text-white shadow-sm`}
        >
          {initials}
        </div>
        <span className="truncate text-sm font-medium text-slate-200">
          {username}
        </span>
      </div>
      <span
        title="Online"
        className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
      ></span>
    </div>
  );
};

export default ClientAvatar;
