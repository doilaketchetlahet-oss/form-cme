"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import styles from "@/app/home.module.css";

export function GameRailControls({ railId = "home-game-rail" }: { railId?: string }) {
  function moveGallery(direction: number) {
    const rail = document.getElementById(railId);
    if (!rail) return;
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollBy({
      left: direction * rail.clientWidth * 0.75,
      behavior: reduceMotion ? "instant" : "smooth",
    });
  }

  return (
    <div className={styles.galleryBottom}>
      <span>Chơi thử trực tiếp trên trình duyệt</span>
      <div>
        <button
          type="button"
          aria-label="Xem game trước"
          onClick={() => moveGallery(-1)}
        >
          <ArrowLeft size={19} />
        </button>
        <button
          type="button"
          aria-label="Xem game tiếp theo"
          onClick={() => moveGallery(1)}
        >
          <ArrowRight size={19} />
        </button>
      </div>
    </div>
  );
}
