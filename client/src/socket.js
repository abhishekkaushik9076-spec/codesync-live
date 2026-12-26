import { io } from "socket.io-client";

export const initSocket = async () => {
  const rawUrl =
    import.meta.env.VITE_BACKEND_URL ||
    import.meta.env.VITE_SOCKET_URL ||
    "https://codesync-live-h18w.onrender.com";
  const backendUrl = rawUrl.replace(/\/+$/, "");

  const options = {
    forceNew: true,
    reconnectionAttempts: 5,
    timeout: 30000,
    transports: ["polling", "websocket"],
    auth: {
      token: localStorage.getItem("token"),
    },
  };

  return io(backendUrl, options);
};
