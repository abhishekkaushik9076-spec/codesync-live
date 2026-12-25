import React, { useState, useRef, useEffect } from "react";
import toast from "react-hot-toast";
import {
  useLocation,
  useNavigate,
  Navigate,
  useParams,
} from "react-router-dom";
import { initSocket } from "../socket";
import ClientAvatar from "../components/ClientAvatar";
import Editor from "../components/Editor";
import VideoCall from "../components/VideoCall";

const fileExtensionMap = {
  javascript: "js",
  python: "py",
  cpp: "cpp",
  java: "java",
};

const EditorPage = () => {
  const [socket, setSocket] = useState(null);
  const location = useLocation();
  const { roomId } = useParams();
  const navigate = useNavigate();

  const savedUser = JSON.parse(localStorage.getItem("user") || "{}");
  const displayUsername = location.state?.username || savedUser.name;

  const [clients, setClients] = useState([]);
  const [code, setCode] = useState("// Loading workspace...\n");
  const [language, setLanguage] = useState("javascript");
  const [output, setOutput] = useState("");
  const [isError, setIsError] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const codeRef = useRef(code);
  useEffect(() => {
    codeRef.current = code;
  }, [code]);

  useEffect(() => {
    if (!displayUsername) return;
    let isMounted = true;
    let activeSocket = null;

    const init = async () => {
      activeSocket = await initSocket();
      if (!isMounted) {
        activeSocket.disconnect();
        return;
      }

      setSocket(activeSocket);

      const handleErrors = (err) => {
        console.error("Socket error:", err);
        toast.error(
          "Session expired or connection failed. Please login again.",
        );
        navigate("/auth");
      };

      activeSocket.on("connect_error", handleErrors);
      activeSocket.on("connect_failed", handleErrors);

      activeSocket.emit("join", {
        roomId,
        username: displayUsername,
      });

      activeSocket.on("room-full", ({ message }) => {
        toast.error(message);
        navigate("/");
      });

      activeSocket.on(
        "sync-code",
        ({
          code: savedCode,
          language: savedLang,
          isHost: hostStatus,
          isLocked: lockStatus,
        }) => {
          if (savedCode !== null) setCode(savedCode);
          if (savedLang) setLanguage(savedLang);
          if (typeof hostStatus === "boolean") setIsHost(hostStatus);
          if (typeof lockStatus === "boolean") setIsLocked(lockStatus);
        },
      );

      activeSocket.on("room-lock-updated", ({ isLocked: updatedLock }) => {
        setIsLocked(updatedLock);
        toast(
          updatedLock
            ? "🔒 Room locked by Host (View-Only mode)"
            : "🔓 Room unlocked by Host (Editing enabled)",
        );
      });

      activeSocket.on("language-change", ({ language: newLang }) => {
        setLanguage(newLang);
        toast(`Language switched to ${newLang.toUpperCase()}`, { icon: "🔄" });
      });

      activeSocket.on(
        "code-output",
        ({ output: sharedOutput, isError: sharedError }) => {
          setOutput(sharedOutput);
          setIsError(sharedError);
        },
      );

      activeSocket.on("joined", ({ clients: updatedClients, username }) => {
        if (username !== displayUsername) {
          toast.success(`${username} joined the room.`);
          activeSocket.emit("code-change", {
            roomId,
            code: codeRef.current,
          });
        }
        const uniqueClients = Array.from(
          new Map(updatedClients.map((c) => [c.socketId, c])).values(),
        );
        setClients(uniqueClients);
      });

      activeSocket.on("disconnected", ({ socketId, username }) => {
        toast.success(`${username} left the room.`);
        setClients((prev) =>
          prev.filter((client) => client.socketId !== socketId),
        );
      });
    };

    init();

    return () => {
      isMounted = false;
      activeSocket?.disconnect();
    };
  }, [roomId, displayUsername, navigate]);

  const canEdit = isHost || !isLocked;

  const toggleRoomLock = () => {
    if (!isHost) return;
    socket?.emit("toggle-room-lock", { roomId });
  };

  const handleLanguageChange = (e) => {
    if (!canEdit) return toast.error("Room is locked by Host");
    const newLang = e.target.value;
    setLanguage(newLang);
    socket?.emit("language-change", { roomId, language: newLang });
  };

  const runCode = async () => {
    if (!canEdit) return toast.error("Room is locked by Host");
    if (!code.trim()) return toast.error("Write some code first!");

    setIsRunning(true);
    setOutput("Running...");
    setIsError(false);

    try {
      const backendUrl =
        import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
      const response = await fetch(`${backendUrl}/api/execute`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
        body: JSON.stringify({ language, code }),
      });

      const data = await response.json();
      const finalError = Boolean(data.error || data.stderr);
      const finalOutput =
        data.error || data.output || "Program finished with no output.";

      setIsError(finalError);
      setOutput(finalOutput);

      socket?.emit("code-output", {
        roomId,
        output: finalOutput,
        isError: finalError,
      });
    } catch {
      setIsError(true);
      setOutput("Failed to connect to execution server.");
    } finally {
      setIsRunning(false);
    }
  };

  const downloadCode = () => {
    if (!code.trim()) return toast.error("Nothing to download!");

    const ext = fileExtensionMap[language] || "txt";
    const fileName = `CodeSync_${roomId.slice(0, 6)}.${ext}`;

    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();

    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${fileName}`);
  };

  const copyRoomId = async () => {
    try {
      await navigator.clipboard.writeText(roomId);
      toast.success("Room ID copied to clipboard");
    } catch {
      toast.error("Could not copy Room ID");
    }
  };

  const leaveRoom = () => navigate("/");
  if (!displayUsername) {
    return <Navigate to="/" />;
  }

  return (
    <div className="relative flex h-screen overflow-hidden bg-transparent text-white">
      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
        />
      )}

      {/* Transparent Constellation Sidebar (Same as Output Console) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col justify-between overflow-y-auto border-r border-slate-800/70 bg-slate-950/90 p-4 transition-transform duration-200 md:static md:translate-x-0 md:bg-[#020617]/25 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          <div className="mb-4 flex items-center justify-between border-b border-slate-800/70 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-indigo-500/30">
                <img
                  src="/hero.png"
                  alt="CodeSync Live"
                  className="h-full w-full scale-135 object-cover"
                />
              </div>
              <h3 className="text-lg font-bold tracking-tight text-white">
                CodeSync Live
              </h3>
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white md:hidden"
            >
              ✕
            </button>
          </div>

          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Connected Users ({clients.length})
          </p>

          <div className="space-y-1.5">
            {clients.map((client) => (
              <ClientAvatar key={client.socketId} username={client.username} />
            ))}
          </div>

          <VideoCall
            socket={socket}
            roomId={roomId}
            username={displayUsername}
          />
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <button
            onClick={copyRoomId}
            className="w-full rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
          >
            Copy Room ID
          </button>
          <button
            onClick={leaveRoom}
            className="w-full rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-rose-500"
          >
            Leave Room
          </button>
        </div>
      </aside>

      {/* Main Editor + Output Area */}
      <main className="flex flex-1 flex-col overflow-hidden bg-transparent">
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-slate-800/70 bg-[#020617]/25 px-3 py-2 sm:px-5">
          <div className="flex items-center gap-2 text-xs text-slate-400 sm:gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-sm text-white md:hidden"
              title="Open participants & call"
            >
              ☰
            </button>

            <div className="flex items-center gap-1.5">
              <span className="hidden sm:inline">You:</span>
              <span className="rounded bg-indigo-500/20 px-2 py-1 font-semibold text-indigo-300">
                {displayUsername} {isHost && "👑"}
              </span>
            </div>

            <div className="hidden items-center gap-1.5 lg:flex">
              <span>Room:</span>
              <code className="rounded bg-slate-900/60 px-2 py-1 font-mono text-slate-200">
                {roomId}
              </code>
            </div>

            {isHost ? (
              <button
                onClick={toggleRoomLock}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  isLocked
                    ? "bg-amber-600/90 text-white hover:bg-amber-500"
                    : "border border-slate-700 bg-slate-900/60 text-slate-200 hover:bg-slate-800"
                }`}
              >
                {isLocked ? "🔒 Locked (Host Only)" : "🔓 Editing Open"}
              </button>
            ) : (
              isLocked && (
                <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-300">
                  👁 View Only
                </span>
              )
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <select
              value={language}
              disabled={!canEdit}
              onChange={handleLanguageChange}
              className="rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-xs text-white outline-none focus:border-indigo-500 disabled:opacity-50 sm:px-3 sm:text-sm"
            >
              <option value="javascript">JavaScript</option>
              <option value="python">Python</option>
              <option value="cpp">C++</option>
              <option value="java">Java</option>
            </select>

            <button
              onClick={downloadCode}
              title="Download code file"
              className="rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500/50 hover:bg-slate-800 sm:px-3.5 sm:text-sm"
            >
              ⬇ <span className="hidden sm:inline">Download</span>
            </button>

            <button
              onClick={runCode}
              disabled={isRunning || !canEdit}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 sm:px-4 sm:text-sm"
            >
              {isRunning ? "Running..." : "▶ Run"}
            </button>
          </div>
        </header>

        {/* Code Editor */}
        <div
          className={`flex-1 overflow-hidden ${
            !canEdit ? "pointer-events-none opacity-85" : ""
          }`}
        >
          <Editor
            socket={socket}
            roomId={roomId}
            code={code}
            setCode={setCode}
            language={language}
          />
        </div>

        {/* Transparent Constellation Output Terminal */}
        <section className="h-36 border-t border-slate-800/70 bg-[#020617]/25 p-3 font-mono text-sm sm:h-44">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Output Console
            </span>
            {output && (
              <button
                onClick={() => setOutput("")}
                className="text-xs text-slate-400 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
          <pre
            className={`h-24 overflow-y-auto whitespace-pre-wrap rounded border border-slate-800/60 bg-[#020617]/25 p-2.5 text-xs sm:h-32 ${
              isError ? "text-rose-400" : "text-emerald-400"
            }`}
          >
            {output || 'Click "Run" to see output here...'}
          </pre>
        </section>
      </main>
    </div>
  );
};

export default EditorPage;

