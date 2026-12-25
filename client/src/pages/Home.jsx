import React, { useState } from "react";
import { v4 as uuidV4 } from "uuid";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";

const Home = () => {
  const navigate = useNavigate();
  const savedUser = JSON.parse(localStorage.getItem("user") || "{}");

  const [roomId, setRoomId] = useState("");
  const [username, setUsername] = useState(savedUser.name || "");

  const createNewRoom = (e) => {
    e.preventDefault();
    const id = uuidV4();
    setRoomId(id);
    toast.success("New workspace room generated");
  };

  const joinRoom = () => {
    if (!roomId.trim() || !username.trim()) {
      toast.error("Room ID and Display Name are required");
      return;
    }
    navigate(`/editor/${roomId.trim()}`, {
      state: { username: username.trim() },
    });
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    toast.success("Logged out");
    navigate("/auth");
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-transparent px-4 py-8 text-white">
      {/* Top User Bar */}
      <div className="mb-6 flex w-full max-w-md items-center justify-between rounded-xl border border-slate-800/80 bg-slate-900/75 px-4 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold">
            {(savedUser.name || "U")[0].toUpperCase()}
          </span>
          <div className="truncate">
            <p className="truncate text-xs font-semibold text-white">
              {savedUser.name}
            </p>
            <p className="truncate text-[10px] text-slate-400">
              {savedUser.email}
            </p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="ml-2 shrink-0 rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
        >
          Logout
        </button>
      </div>

      {/* Main Workspace Card */}
      <div className="w-full max-w-md rounded-2xl border border-slate-800/80 bg-slate-900/80 p-6 shadow-2xl backdrop-blur-md sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-indigo-500/30">
            <img
              src="/hero.png"
              alt="CodeSync Live"
              className="h-full w-full scale-135 object-cover"
            />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              CodeSync Live
            </h1>
            <p className="text-xs text-slate-400">
              Real-time collaborative coding &amp; video rooms
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Room ID
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && joinRoom()}
                placeholder="Paste Room ID or click Generate"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 font-mono text-xs text-white outline-none focus:border-indigo-500 sm:text-sm"
              />
              <button
                type="button"
                onClick={createNewRoom}
                className="shrink-0 rounded-xl border border-indigo-500/40 bg-indigo-600/20 px-3.5 py-2.5 text-xs font-semibold text-indigo-300 transition hover:bg-indigo-600/30"
              >
                + Generate
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Display Name
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && joinRoom()}
              placeholder="Your Name"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
            />
          </div>

          <button
            onClick={joinRoom}
            className="mt-2 w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500"
          >
            Join Workspace →
          </button>
        </div>
      </div>
    </div>
  );
};

export default Home;
