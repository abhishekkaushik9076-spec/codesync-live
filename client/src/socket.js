import { io } from "socket.io-client";

export const initSocket = async () => {
  const backendUrl =
    import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";
  return io(backendUrl, {
    "force new connection": true,
    reconnectionAttempts: "Infinity",
    timeout: 10000,
    transports: ["websocket"],
    auth: {
      token: localStorage.getItem("token"),
    },
  });
};
