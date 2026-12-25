import express from "express";
import http from "http";
import { Server } from "socket.io";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import vm from "vm";
import { exec } from "child_process";
import fs from "fs/promises";
import path from "path";
import os from "os";
import Room from "./models/Room.js";
import authRoutes from "./routes/auth.js";
import {
  protectRoute,
  verifySocketToken,
} from "./middleware/authMiddleware.js";

dotenv.config();

const allowedOrigins = [
  "http://localhost:5173",
  "https://vercel.app",
  process.env.CLIENT_URL,
].filter(Boolean);

const app = express();
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  next();
});
app.use("/api/auth", authRoutes);

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

io.use(verifySocketToken);

const MAX_ROOM_USERS = 10;
const userSocketMap = {};

const getAllConnectedClients = (roomId) => {
  return Array.from(io.sockets.adapter.rooms.get(roomId) || []).map(
    (socketId) => ({
      socketId,
      username: userSocketMap[socketId],
    }),
  );
};

// Socket.IO Connection Logic
io.on("connection", (socket) => {
  socket.on("join", async ({ roomId, username }) => {
    const existingClients = getAllConnectedClients(roomId);
    if (existingClients.length >= MAX_ROOM_USERS) {
      socket.emit("room-full", {
        message: `Room is full (Maximum ${MAX_ROOM_USERS} participants allowed).`,
      });
      return;
    }

    userSocketMap[socket.id] = username;
    socket.join(roomId);

    let room = await Room.findOne({ roomId });
    if (!room) {
      room = await Room.create({
        roomId,
        hostId: socket.user.id,
        isLocked: false,
      });
    } else if (!room.hostId) {
      room.hostId = socket.user.id;
      await room.save();
    }

    socket.emit("sync-code", {
      code: room.code,
      language: room.language,
      isHost: room.hostId === socket.user.id,
      isLocked: room.isLocked,
    });

    const clients = getAllConnectedClients(roomId);
    clients.forEach(({ socketId }) => {
      io.to(socketId).emit("joined", {
        clients,
        username,
        socketId: socket.id,
      });
    });
  });

  socket.on("toggle-room-lock", async ({ roomId }) => {
    const room = await Room.findOne({ roomId });
    if (!room || room.hostId !== socket.user.id) return;
    room.isLocked = !room.isLocked;
    await room.save();
    io.to(roomId).emit("room-lock-updated", { isLocked: room.isLocked });
  });

  socket.on("code-change", ({ roomId, code }) => {
    socket.in(roomId).emit("code-change", { code });
  });

  socket.on("language-change", async ({ roomId, language }) => {
    socket.in(roomId).emit("language-change", { language });
    await Room.findOneAndUpdate({ roomId }, { language }, { upsert: true });
  });

  socket.on("code-output", ({ roomId, output, isError }) => {
    socket.in(roomId).emit("code-output", { output, isError });
  });

  // Native WebRTC Signaling via Socket.IO
  socket.on("webrtc-join", ({ roomId, username }) => {
    const roomSockets = Array.from(io.sockets.adapter.rooms.get(roomId) || []);
    const existingUsers = roomSockets
      .filter((id) => id !== socket.id && userSocketMap[id])
      .map((id) => ({ socketId: id, username: userSocketMap[id] }));

    socket.emit("webrtc-existing-users", { users: existingUsers });
    socket.in(roomId).emit("webrtc-user-joined", {
      socketId: socket.id,
      username,
    });
  });

  socket.on("webrtc-offer", ({ to, offer, username }) => {
    io.to(to).emit("webrtc-offer", { from: socket.id, offer, username });
  });

  socket.on("webrtc-answer", ({ to, answer }) => {
    io.to(to).emit("webrtc-answer", { from: socket.id, answer });
  });

  socket.on("webrtc-ice-candidate", ({ to, candidate }) => {
    io.to(to).emit("webrtc-ice-candidate", { from: socket.id, candidate });
  });

  socket.on("save-code", async ({ roomId, code, language }) => {
    await Room.findOneAndUpdate(
      { roomId },
      { code, ...(language && { language }) },
      { upsert: true },
    );
  });

  socket.on("disconnecting", () => {
    const rooms = [...socket.rooms];
    rooms.forEach((roomId) => {
      socket.in(roomId).emit("disconnected", {
        socketId: socket.id,
        username: userSocketMap[socket.id],
      });
    });
    delete userSocketMap[socket.id];
  });
});

// Helper to run shell commands with timeout
const runCommand = (cmd, cwd) =>
  new Promise((resolve) => {
    exec(cmd, { cwd, timeout: 5000 }, (error, stdout, stderr) => {
      resolve({
        stdout: stdout || "",
        stderr: stderr || (error && !stderr ? error.message : ""),
      });
    });
  });

// Fallback to Wandbox API if local compiler is missing (Render Linux container)
const runViaWandbox = async (language, code, stdin = "") => {
  const compilerMap = {
    cpp: "gcc-head",
    python: "cpython-head",
    javascript: "nodejs-head",
    java: "openjdk-head",
  };
  const response = await fetch("https://wandbox.org", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      compiler: compilerMap[language],
      code,
      stdin,
    }),
  });
  const data = await response.json();
  const err = data.compiler_error || data.program_error || "";
  return {
    output: data.program_output || err || "Program finished with no output.",
    stderr: err,
  };
};

// Protected Code Execution Endpoint
app.post("/api/execute", protectRoute, async (req, res) => {
  const { language, code, stdin = "" } = req.body;

  try {
    if (language === "javascript") {
      const logs = [];
      const sandbox = {
        console: {
          log: (...args) => logs.push(args.map(String).join(" ")),
          error: (...args) => logs.push("Error: " + args.map(String).join(" ")),
          warn: (...args) => logs.push("Warn: " + args.map(String).join(" ")),
        },
      };
      vm.createContext(sandbox);
      vm.runInContext(code, sandbox, { timeout: 3000 });
      return res.json({
        output: logs.join("\n") || "Program finished with no output.",
        stderr: "",
      });
    }

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "codesync-"));

    try {
      if (language === "cpp") {
        const src = path.join(tempDir, "main.cpp");
        const out = path.join(
          tempDir,
          process.platform === "win32" ? "main.exe" : "main",
        );
        await fs.writeFile(src, code);
        const compile = await runCommand(`g++ "${src}" -o "${out}"`, tempDir);
        if (
          compile.stderr &&
          (compile.stderr.includes("not recognized") ||
            compile.stderr.includes("not found"))
        ) {
          const fallback = await runViaWandbox(language, code, stdin);
          return res.json(fallback);
        }
        if (compile.stderr) {
          return res.json({ output: compile.stderr, stderr: compile.stderr });
        }
        const run = await runCommand(`"${out}"`, tempDir);
        return res.json({
          output:
            run.stdout || run.stderr || "Program finished with no output.",
          stderr: run.stderr,
        });
      }

      if (language === "python") {
        const src = path.join(tempDir, "main.py");
        await fs.writeFile(src, code);
        const run = await runCommand(`python3 "${src}"`, tempDir);
        if (
          run.stderr &&
          (run.stderr.includes("not recognized") ||
            run.stderr.includes("not found"))
        ) {
          const fallback = await runViaWandbox(language, code, stdin);
          return res.json(fallback);
        }
        return res.json({
          output:
            run.stdout || run.stderr || "Program finished with no output.",
          stderr: run.stderr,
        });
      }

      if (language === "java") {
        const src = path.join(tempDir, "Main.java");
        await fs.writeFile(src, code);
        const compile = await runCommand(`javac "${src}"`, tempDir);
        if (
          compile.stderr &&
          (compile.stderr.includes("not recognized") ||
            compile.stderr.includes("not found"))
        ) {
          const fallback = await runViaWandbox(language, code, stdin);
          return res.json(fallback);
        }
        if (compile.stderr) {
          return res.json({ output: compile.stderr, stderr: compile.stderr });
        }
        const run = await runCommand(`java Main`, tempDir);
        return res.json({
          output:
            run.stdout || run.stderr || "Program finished with no output.",
          stderr: run.stderr,
        });
      }

      return res.status(400).json({ error: "Unsupported language" });
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  } catch (error) {
    console.error("Execution error:", error);
    res.json({
      output: error.message || "Execution error",
      stderr: error.message || "Execution error",
    });
  }
});

app.get("/", (req, res) => {
  res.send("Collaborative Code Editor Server Running");
});

const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB Connected");
    server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => console.error("MongoDB connection error:", err));
