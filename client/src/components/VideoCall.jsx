import React, { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";


const ICE_SERVERS = { iceServers: [] };



const VideoTile = ({ stream, username, isLocal }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="relative aspect-video overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
      <video
        ref={ref}
        autoPlay
        playsInline
        muted={isLocal}
        className="h-full w-full object-cover"
      />
      <span className="absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-slate-900/85 px-1.5 py-0.5 text-[10px] text-white">
        {username} {isLocal && "(You)"}
      </span>
    </div>
  );
};

const createFallbackStream = async () => {
  const canvas = Object.assign(document.createElement("canvas"), {
    width: 320,
    height: 240,
  });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, 320, 240);
  const videoTrack = canvas.captureStream(5).getVideoTracks()[0];
  try {
    const audio = await navigator.mediaDevices.getUserMedia({ audio: true });
    return new MediaStream([videoTrack, ...audio.getAudioTracks()]);
  } catch {
    return new MediaStream([videoTrack]);
  }
};

const VideoCall = ({ socket, roomId, username }) => {
  const [localStream, setLocalStream] = useState(null);
  const [peers, setPeers] = useState([]);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [sharing, setSharing] = useState(false);

  const pcsRef = useRef({});
  const remoteStreamsRef = useRef({});
  const iceQueueRef = useRef({});
  const streamRef = useRef(null);
  const screenRef = useRef(null);

  useEffect(() => {
    if (!socket) return;
    let active = true;

    const upsertPeer = (socketId, stream, remoteName) => {
      setPeers((prev) => {
        const exists = prev.some((p) => p.socketId === socketId);
        if (exists) {
          return prev.map((p) =>
            p.socketId === socketId
              ? { ...p, stream, username: remoteName || p.username }
              : p
          );
        }
        return [
          ...prev,
          { socketId, stream, username: remoteName || "User" },
        ];
      });
    };

    const removePeer = (socketId) => {
      pcsRef.current[socketId]?.close();
      delete pcsRef.current[socketId];
      delete remoteStreamsRef.current[socketId];
      delete iceQueueRef.current[socketId];
      setPeers((prev) => prev.filter((p) => p.socketId !== socketId));
    };

    const flushIceQueue = async (socketId) => {
      const pc = pcsRef.current[socketId];
      const queue = iceQueueRef.current[socketId] || [];
      while (queue.length > 0 && pc?.remoteDescription) {
        const candidate = queue.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.error("ICE candidate error:", err);
        }
      }
    };

    const createPeerConnection = (targetSocketId, targetName) => {
      if (pcsRef.current[targetSocketId]) return pcsRef.current[targetSocketId];

      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcsRef.current[targetSocketId] = pc;
      iceQueueRef.current[targetSocketId] = [];

      const remoteStream = new MediaStream();
      remoteStreamsRef.current[targetSocketId] = remoteStream;
      upsertPeer(targetSocketId, remoteStream, targetName);

      streamRef.current?.getTracks().forEach((track) => {
        pc.addTrack(track, streamRef.current);
      });

      pc.ontrack = (event) => {
        if (event.track && !remoteStream.getTracks().includes(event.track)) {
          remoteStream.addTrack(event.track);
        }
        upsertPeer(targetSocketId, new MediaStream(remoteStream.getTracks()), targetName);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("webrtc-ice-candidate", {
            to: targetSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (["disconnected", "failed", "closed"].includes(pc.connectionState)) {
          removePeer(targetSocketId);
        }
      };

      return pc;
    };

    (async () => {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 320 },
            height: { ideal: 240 },
            frameRate: { ideal: 15 },
          },
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      } catch {
        setCamOn(false);
        stream = await createFallbackStream();
      }

      if (!active) return stream.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      setLocalStream(stream);

      socket.on("webrtc-existing-users", async ({ users }) => {
        for (const user of users) {
          const pc = createPeerConnection(user.socketId, user.username);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit("webrtc-offer", { to: user.socketId, offer, username });
        }
      });

      socket.on("webrtc-user-joined", ({ socketId, username: remoteName }) => {
        createPeerConnection(socketId, remoteName);
      });

      socket.on("webrtc-offer", async ({ from, offer, username: remoteName }) => {
        const pc = createPeerConnection(from, remoteName);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        await flushIceQueue(from);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("webrtc-answer", { to: from, answer });
      });

      socket.on("webrtc-answer", async ({ from, answer }) => {
        const pc = pcsRef.current[from];
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(answer));
          await flushIceQueue(from);
        }
      });

      socket.on("webrtc-ice-candidate", async ({ from, candidate }) => {
        const pc = pcsRef.current[from];
        if (!pc || !candidate) return;
        if (pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch {}
        } else {
          iceQueueRef.current[from] = iceQueueRef.current[from] || [];
          iceQueueRef.current[from].push(candidate);
        }
      });

      socket.on("disconnected", ({ socketId }) => removePeer(socketId));

      socket.emit("webrtc-join", { roomId, username });
    })();

    return () => {
      active = false;
      [
        "webrtc-existing-users",
        "webrtc-user-joined",
        "webrtc-offer",
        "webrtc-answer",
        "webrtc-ice-candidate",
        "disconnected",
      ].forEach((ev) => socket.off(ev));
      screenRef.current?.stop();
      Object.values(pcsRef.current).forEach((pc) => pc.close());
      pcsRef.current = {};
      remoteStreamsRef.current = {};
      iceQueueRef.current = {};
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [socket, roomId, username]);

  const swapVideoTrack = (track) => {
    Object.values(pcsRef.current).forEach((pc) => {
      const sender = pc.getSenders().find((s) => s.track?.kind === "video");
      sender?.replaceTrack(track);
    });
  };

  const toggleScreen = async () => {
    if (sharing) {
      screenRef.current?.stop();
      screenRef.current = null;
      setSharing(false);
      const camTrack = streamRef.current?.getVideoTracks()[0];
      if (camTrack) swapVideoTrack(camTrack);
      setLocalStream(streamRef.current);
      return;
    }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15 } },
      });
      const track = screen.getVideoTracks()[0];
      screenRef.current = track;
      setSharing(true);
      swapVideoTrack(track);
      setLocalStream(
        new MediaStream([track, ...streamRef.current.getAudioTracks()])
      );
      track.onended = () => toggleScreen();
    } catch {
      toast.error("Screen share cancelled");
    }
  };

  const toggleTrack = (kind, setter) => {
    const track =
      kind === "audio"
        ? streamRef.current?.getAudioTracks()[0]
        : streamRef.current?.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setter(track.enabled);
    }
  };

  return (
    <div className="mt-4 border-t border-slate-800/80 pt-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        Live Video & Voice
      </p>
      <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
        {localStream && (
          <VideoTile
            stream={localStream}
            username={sharing ? `${username} (Screen)` : username}
            isLocal
          />
        )}
        {peers.map((p) => (
          <VideoTile key={p.socketId} stream={p.stream} username={p.username} />
        ))}
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs font-medium">
        <button
          onClick={() => toggleTrack("audio", setMicOn)}
          className={`rounded-lg py-1.5 ${micOn ? "bg-slate-800 text-slate-200" : "bg-rose-600 text-white"}`}
        >
          {micOn ? "Mic On" : "Mic Muted"}
        </button>
        <button
          onClick={() => toggleTrack("video", setCamOn)}
          className={`rounded-lg py-1.5 ${camOn ? "bg-slate-800 text-slate-200" : "bg-rose-600 text-white"}`}
        >
          {camOn ? "Cam On" : "Cam Off"}
        </button>
        <button
          onClick={toggleScreen}
          className={`col-span-2 rounded-lg py-1.5 font-semibold text-white ${sharing ? "bg-amber-600" : "bg-indigo-600 hover:bg-indigo-500"}`}
>
{sharing ? "Stop Screen Share" : "Share Screen"}
</button>
</div>
</div>


);
};
export default VideoCall;
