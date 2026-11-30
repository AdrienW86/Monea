"use client";
import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, BellRing, Download } from "lucide-react";

const SW_URL = "/admin-app/sw.js";
const SCOPE = "/admin";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function keyBytes(base64url: string): Uint8Array {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
function deviceLabel() {
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || isIos() ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Appareil";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return `${device}${browser ? ` · ${browser}` : ""}`;
}
async function post(body: unknown) {
  const r = await fetch("/api/admin/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(json.error || "Action impossible.");
  return json as { sent?: number };
}
const register = () => navigator.serviceWorker.register(SW_URL, { scope: SCOPE });

/** Installation de l'application (Android/ordinateur) ou consigne iPhone. */
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  useEffect(() => {
    setInstalled(isStandalone());
    setIos(isIos());
    if ("serviceWorker" in navigator) register().catch(() => undefined);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (installed) return null;
  if (prompt)
    return (
      <button
        type="button"
        className="pwa-button"
        onClick={async () => {
          await prompt.prompt();
          await prompt.userChoice;
          setPrompt(null);
        }}
      >
        <Download size={16} /> Installer l’application
      </button>
    );
  if (ios)
    return (
      <p className="pwa-hint">
        Sur iPhone : bouton Partager puis « Sur l’écran d’accueil » pour
        installer l’application.
      </p>
    );
  return null;
}

type State = "loading" | "unavailable" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** Notifications sur cet appareil (nouveaux messages, demandes du site). */
export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const sync = useCallback(async (sub: PushSubscription) => {
    const json = sub.toJSON();
    await post({ action: "subscribe", endpoint: sub.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, label: deviceLabel() });
  }, []);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!publicKey) return setState("unavailable");
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) return setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      if (Notification.permission === "denied") return setState("denied");
      try {
        const reg = await register();
        const sub = await reg.pushManager.getSubscription();
        if (cancelled) return;
        if (sub) void sync(sub).catch(() => undefined);
        setState(sub ? "on" : "off");
      } catch {
        if (!cancelled) setState("unsupported");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicKey, sync]);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  };
  if (state === "loading" || state === "unavailable") return null;
  return (
    <div className="pwa-push">
      {state === "on" && (
        <>
          <span className="pwa-on">
            <BellRing size={15} /> Notifications activées
          </span>
          <button type="button" disabled={busy} onClick={() => run(async () => {
            const r = await post({ action: "test" });
            setMessage(r.sent ? "Notification de test envoyée." : "Aucun appareil n’a répondu : désactivez puis réactivez.");
          })}>
            Tester
          </button>
          <button type="button" disabled={busy} onClick={() => run(async () => {
            const reg = await register();
            const sub = await reg.pushManager.getSubscription();
            if (sub) {
              await post({ action: "unsubscribe", endpoint: sub.endpoint }).catch(() => undefined);
              await sub.unsubscribe();
            }
            setState("off");
          })}>
            Désactiver
          </button>
        </>
      )}
      {state === "off" && (
        <button type="button" className="pwa-button" disabled={busy} onClick={() => run(async () => {
          const permission = await Notification.requestPermission();
          if (permission !== "granted") {
            setState(permission === "denied" ? "denied" : "off");
            return;
          }
          const reg = await register();
          const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) as BufferSource });
          try {
            await sync(sub);
          } catch (e) {
            await sub.unsubscribe();
            throw e;
          }
          setState("on");
          setMessage("Notifications activées sur cet appareil.");
        })}>
          <Bell size={16} /> Activer les notifications
        </button>
      )}
      {state === "denied" && (
        <span className="pwa-hint">
          <BellOff size={15} /> Notifications bloquées : autorisez-les dans les réglages du navigateur.
        </span>
      )}
      {state === "ios-install" && (
        <span className="pwa-hint">
          <Bell size={15} /> Pour les notifications sur iPhone, installez d’abord l’application sur l’écran d’accueil.
        </span>
      )}
      {state === "unsupported" && <span className="pwa-hint">Notifications non prises en charge par ce navigateur.</span>}
      {message && <span role="status" className="pwa-hint">{message}</span>}
    </div>
  );
}
