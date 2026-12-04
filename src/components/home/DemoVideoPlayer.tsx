"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import styles from "@/app/home.module.css";

export function DemoVideoPlayer() {
  const demoRef = useRef<HTMLVideoElement>(null);
  const [demoStarted, setDemoStarted] = useState(false);

  function playDemo() {
    const video = demoRef.current;
    if (!video) return;
    setDemoStarted(true);
    // Started by the visitor's click, so the clip can play with its sound.
    void video.play().catch(() => undefined);
  }

  return (
    <div className={styles.demoFrame} data-sc-in>
      <video
        ref={demoRef}
        className={styles.demoVideo}
        src="/landing/intro-demo.mp4"
        poster="/landing/intro-demo-poster.webp"
        preload="none"
        playsInline
        controls={demoStarted}
        aria-label="Video giới thiệu I-solution Manager, dài 1 phút"
      />
      {!demoStarted && (
        <button
          type="button"
          className={styles.demoPlay}
          onClick={playDemo}
          aria-label="Phát video giới thiệu dài 1 phút"
        >
          <span className={styles.demoPlayInner}>
            <span className={styles.demoPlayIcon}>
              <Play size={28} fill="currentColor" strokeWidth={0} />
            </span>
            <span className={styles.demoPlayLabel}>Xem video · 1:00</span>
          </span>
        </button>
      )}
    </div>
  );
}
