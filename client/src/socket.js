import { io } from "socket.io-client";

export const initSocket = async () => {
  const options = {
    forceNew: true,
    reconnectionAttempts: 5,
    timeout: 20000,
    transports: ["websocket", "polling"],
    auth: {
      token: localStorage.getItem("token"),
    },
  };

  const backendUrl =
    import.meta.env.VITE_BACKEND_URL ||
    import.meta.env.VITE_SOCKET_URL ||
    "http://localhost:5000";

  return io(backendUrl, options);
};
