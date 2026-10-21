import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { createElement } from "react";
import {
  AudioBridgeHandle,
  AudioBridgeProps,
  parseBridgeMessage,
  READY_MESSAGE,
} from "./AudioBridge.types";

// Gives the page the same `window.ReactNativeWebView.postMessage` API it has
// inside a native WebView, backed by window.postMessage to the parent.
const SHIM = `<script>window.ReactNativeWebView={postMessage:function(d){parent.postMessage({__dialoqBridge:true,data:d},"*");}};</script>`;

/**
 * Web counterpart of the native WebView bridge: a hidden same-origin iframe
 * that runs the exact same WebRTC page, so the app also works in a browser.
 */
const AudioBridge = forwardRef<AudioBridgeHandle, AudioBridgeProps>(
  function AudioBridge({ html, onMessage }, ref) {
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const readyRef = useRef(false);
    const queueRef = useRef<string[]>([]);
    const onMessageRef = useRef(onMessage);
    onMessageRef.current = onMessage;

    const srcDoc = useMemo(() => html.replace(/<head>/i, `<head>${SHIM}`), [html]);

    const run = (script: string) => {
      const win = iframeRef.current?.contentWindow as (Window & { eval: (s: string) => unknown }) | null;
      try {
        win?.eval(script);
      } catch (err) {
        console.warn("AudioBridge script failed:", err);
      }
    };

    useEffect(() => {
      readyRef.current = false;
    }, [srcDoc]);

    useEffect(() => {
      const listener = (event: MessageEvent) => {
        if (event.source !== iframeRef.current?.contentWindow) return;
        if (!event.data || (!event.data.__dialoqBridge && !event.data.__vadidenBridge)) return;
        const message = parseBridgeMessage(event.data.data);
        if (!message) return;
        if (message.type === READY_MESSAGE) {
          readyRef.current = true;
          queueRef.current.splice(0).forEach(run);
          return;
        }
        onMessageRef.current(message);
      };
      window.addEventListener("message", listener);
      return () => window.removeEventListener("message", listener);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        inject(script: string) {
          if (readyRef.current) run(script);
          else queueRef.current.push(script);
        },
      }),
      [],
    );

    return createElement("iframe", {
      ref: iframeRef,
      srcDoc,
      title: "audio-bridge",
      allow: "microphone; autoplay",
      "aria-hidden": true,
      style: {
        position: "absolute",
        width: 1,
        height: 1,
        opacity: 0,
        border: 0,
        pointerEvents: "none",
      },
    });
  },
);

export default AudioBridge;
