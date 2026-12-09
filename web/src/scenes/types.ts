import type * as THREE from 'three';
import type { Engine } from '../core/Engine';
import type { Input } from '../core/Input';
import type { Assets } from '../core/Assets';
import type { ApiClient } from '../api/client';
import type { Store } from '../app/store';
import type { UI } from '../ui/UI';
import type { FPController } from '../core/FPController';
import type { Interactor } from '../core/Interactor';
import type { ExitResult, LineInfo, Spawn } from '../api/types';

export type SceneId = 'ride' | 'platform' | 'concourse' | 'city' | 'shop' | 'world' | 'xlworld' | 'stationworld' | 'streetsample' | 'stop';

/**
 * The player's pose inside a train car, in car-local terms so it carries over between the ride car
 * and the platform scene's train: u = metres along the direction of travel from the car centre,
 * w = metres to the left of travel, (fx, fw) = horizontal look direction in the same axes. Both ends map
 * it with a rotation (never a mirror), whichever side the platform happens to be on.
 */
export interface TrainPose {
  u: number;
  w: number;
  fx: number;
  fw: number;
  pitch: number;
}

/** Ride -> platform: the train is braking into the station, `remaining` metres from its stop. */
export interface ArrivalHandoff {
  pose: TrainPose;
  remaining: number;
  v: number;
  /** N was pressed during the approach: close the doors again right after stopping and ride on */
  jump?: boolean;
}

/** Platform -> ride: the train has pulled out `travelled` metres; `jump` = the player asked for the next station (N). */
export interface DepartureHandoff {
  pose: TrainPose;
  travelled: number;
  v: number;
  jump?: boolean;
}

/** Platform <-> concourse on the escalators: the rider keeps x, z (shared frame) and the view. */
export interface EscalatorHandoff {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}

/** Parameters each scene receives from the navigator. */
export interface SceneParams {
  /** handoff is filled in just before a prepared ride is swapped in (see Nav.prepare) */
  ride: { from: string; to?: string; direction?: 1 | -1; handoff?: DepartureHandoff };
  platform: { station: string; arrival: 'train' | 'escalator'; direction?: 1 | -1; handoff?: ArrivalHandoff; escalator?: EscalatorHandoff };
  /** station concourse (fare gates, exits): arriving up the escalator from the platform, or in from the street */
  concourse: { station: string; arrival: 'escalator' | 'exit'; exitRef?: string; direction?: 1 | -1; escalator?: EscalatorHandoff };
  city: { station: string; exitRef: string; spawn: Spawn; returnTo?: { x: number; y: number; heading: number } };
  world: { station: string; start?: 'platform' | 'street' };
  xlworld: { station: string; start?: 'platform' | 'street' };
  stationworld: { station: string; start?: 'platform' | 'street'; direction?: 1 | -1; handoff?: ArrivalHandoff };
  streetsample: { variant: 'before' | 'after'; lighting?: 'flat' | 'dusk'; pack?: string };
  stop: { station: string; remaining: string[]; destination: string };
  /** spawn = the street spawn of the exit used, so leaving the shop rebuilds the same city layout */
  shop: { station: string; shopId: string; exitRef: string; spawn: Spawn };
}

/** A scene loaded in the background (no loading screen), waiting to be swapped in. */
export interface Prepared<K extends SceneId = SceneId> {
  readonly id: K;
  readonly params: SceneParams[K];
  /** 'loading' until load() and shader compilation finish */
  readonly state: 'loading' | 'ready' | 'failed' | 'used' | 'discarded';
  readonly ready: Promise<boolean>;
}

/** Navigation API scenes use to move the player through the experience. */
export interface Nav {
  /**
   * Load a scene in the background while the current one keeps running. The prepared scene must not
   * touch shared state (interactor, HUD) until enter(). Discard it if it ends up unused.
   */
  prepare<K extends SceneId>(id: K, params: SceneParams[K]): Prepared<K>;
  /**
   * Swap a ready prepared scene in without the loading screen (optionally a short blink). `before`
   * runs right before the swap (after the blink has covered the screen), to fill in handoff params
   * from the live state. Resolves false if not ready, discarded, or another transition is running.
   */
  handoff(p: Prepared, opts?: { blink?: boolean; before?: () => void }): Promise<boolean>;
  discard(p: Prepared | null | undefined): void;
  title(): void;
  /** resolves false when the switch did not happen (busy, or loading failed) */
  ride(p: SceneParams['ride']): Promise<boolean>;
  platform(p: SceneParams['platform']): Promise<boolean>;
  /** Tap in at the fare gates and return to the platform. */
  enterStation(station: string): Promise<void>;
  /**
   * Ask the backend whether this exit opens a street scene (real-exit rule); loads the city
   * scene if so. Resolves with the decision so the caller can show the message when closed.
   */
  /** gate: false = the player is already outside the fare gates (no card tap before the street) */
  tryExit(station: string, ref: string, opts?: { gate?: boolean }): Promise<ExitResult>;
  /** Open the line map; in choose mode resolves with a destination and starts the ride. */
  /** from: the station the player is at (defaults to the saved location) */
  openLineMap(choose: boolean, from?: string): void;
  openPassport(): void;
  /** Check in at a spot (validates the visit token, shows the stamp + share card flow). */
  checkin(station: string, spotId: string, position: { x: number; y: number }): Promise<void>;
  city(p: SceneParams['city']): Promise<void>;
  world(station: string, start?: 'platform' | 'street'): Promise<boolean>;
  xlworld(station: string, start?: 'platform' | 'street'): Promise<boolean>;
  stationworld(station: string, start?: 'platform' | 'street'): Promise<boolean>;
  concourse(p: SceneParams['concourse']): Promise<boolean>;
  shop(p: SceneParams['shop']): Promise<void>;
}

/** Shared services handed to every scene. */
export interface SceneContext {
  engine: Engine;
  input: Input;
  assets: Assets;
  api: ApiClient;
  store: Store;
  ui: UI;
  player: FPController;
  interactor: Interactor;
  nav: Nav;
  line: LineInfo;
}

export type ProgressFn = (fraction: number, label?: string) => void;

/**
 * Lifecycle: constructor(ctx) -> load(params, progress) -> enter() -> update(dt,t)* -> leave() -> dispose().
 * The navigator owns the transition: it shows the loading overlay during load(), sets
 * engine.scene, calls enter(), and disposes the previous scene after the swap.
 */
export interface GameScene<K extends SceneId = SceneId> {
  readonly id: K;
  readonly scene: THREE.Scene;
  load(params: SceneParams[K], progress: ProgressFn): Promise<void>;
  enter(): void;
  update(dt: number, t: number): void;
  leave(): void;
  dispose(): void;
}

export type SceneFactory<K extends SceneId = SceneId> = (ctx: SceneContext) => GameScene<K>;
