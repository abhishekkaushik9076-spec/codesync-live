import React, { useEffect, useRef } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { oneDark } from "@codemirror/theme-one-dark";

const languageExtensions = {
  javascript: javascript({ jsx: true }),
  python: python(),
  cpp: cpp(),
  java: java(),
};

const Editor = ({ socket, roomId, code, setCode, language }) => {
  const saveTimeoutRef = useRef(null);

  useEffect(() => {
    if (!socket) return;

    const handleCodeChange = ({ code: incomingCode }) => {
      if (incomingCode !== null) {
        setCode(incomingCode);
      }
    };

    socket.on("code-change", handleCodeChange);
    return () => {
      socket.off("code-change", handleCodeChange);
    };
  }, [socket, setCode]);

  const onChange = (value) => {
    setCode(value);

    socket?.emit("code-change", {
      roomId,
      code: value,
    });

    // Debounced auto-save to MongoDB
    clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      socket?.emit("save-code", {
        roomId,
        code: value,
        language,
      });
    }, 1000);
  };

  return (
    <CodeMirror
      value={code}
      height="100%"
      theme={oneDark}
      extensions={[languageExtensions[language] || javascript()]}
      onChange={onChange}
      style={{ fontSize: "15px", height: "100%" }}
    />
  );
};

export default Editor;
