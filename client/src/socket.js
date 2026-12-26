import { io } from "socket.io-client";

export const initSocket = async () => {

     const backendUrl =  
    "https://codesync-live-h18w.onrender.com";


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
