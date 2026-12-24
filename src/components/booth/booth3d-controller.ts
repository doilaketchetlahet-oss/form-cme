/**
 * Tiny bridge between the booth draw screen and the lazily loaded 3D stage.
 * It holds no three.js code, so the draw screen can import it without pulling
 * three.js into its bundle. The stage registers its api while it is mounted.
 */
export type Booth3DWinner = { boothId: string; companyName: string };

export type Booth3DApi = {
  /** Start cycling the highlight over these booth ids (before the server answers). */
  spin: (candidateIds: string[]) => void;
  /** Slow down and stop on the winner(s), fly the camera there; resolves when the reveal is shown. */
  land: (winners: Booth3DWinner[]) => Promise<void>;
  /** Abort a spin without a result (e.g. the draw request failed). */
  stop: () => void;
  /** After the result card is closed: clear the spotlight and fly back to the pool being drawn. */
  reset: () => void;
};

export type Booth3DController = {
  /** The mounted stage's api, or null when the 3D view is not on screen. */
  api: () => Booth3DApi | null;
  /** Called by the stage on mount; returns the unregister function for unmount. */
  register: (api: Booth3DApi) => () => void;
};

export function createBooth3DController(): Booth3DController {
  let current: Booth3DApi | null = null;
  return {
    api: () => current,
    register(api) {
      current = api;
      return () => {
        if (current === api) current = null;
      };
    },
  };
}
