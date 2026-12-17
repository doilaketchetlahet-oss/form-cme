"use client";

import { useEffect, type RefObject } from "react";

/**
 * Progressive-enhancement scroll reveal for public HSCC conference landing pages.
 * - Never hides SSR HTML or above-the-fold elements (preserves instant LCP).
 * - Only animates elements strictly below the initial viewport, once per load.
 * - Respects `prefers-reduced-motion: reduce` and disables completely in editMode.
 */
export function useHsccScrollReveal(
  rootRef: RefObject<HTMLElement | null>,
  disabled: boolean,
) {
  useEffect(() => {
    if (disabled) return;
    const root = rootRef.current;
    if (!root) return;
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>("[data-hscc-reveal]"));
    if (targets.length === 0) return;

    const foldThreshold = window.innerHeight * 0.96;
    const toObserve: HTMLElement[] = [];

    for (const el of targets) {
      // Never hide elements already inside or above the current viewport
      const rect = el.getBoundingClientRect();
      if (rect.top < foldThreshold) {
        el.dataset.hsccRevealState = "visible";
      } else {
        el.dataset.hsccRevealState = "pending";
        toObserve.push(el);
      }
    }

    if (toObserve.length === 0) return;

    const reveal = (el: HTMLElement) => {
      if (el.dataset.hsccRevealState !== "visible") {
        el.dataset.hsccRevealState = "visible";
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            const target = entry.target as HTMLElement;
            reveal(target);
            observer.unobserve(target);
          }
        }
      },
      {
        rootMargin: "0px 0px -36px 0px",
        threshold: 0.02,
      },
    );

    for (const el of toObserve) {
      observer.observe(el);
    }

    // Ensure hash anchor jumps (e.g. #program-overview, #schedule, #dang-ky) reveal immediately
    const onHashChange = () => {
      window.requestAnimationFrame(() => {
        const vh = window.innerHeight;
        for (const el of toObserve) {
          if (el.dataset.hsccRevealState === "pending" && el.getBoundingClientRect().top < vh) {
            reveal(el);
            observer.unobserve(el);
          }
        }
      });
    };
    window.addEventListener("hashchange", onHashChange);

    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [rootRef, disabled]);
}
