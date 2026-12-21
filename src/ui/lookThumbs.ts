/**
 * The little pictures on the look editor's choices, as Football Manager has them: before a hairstyle,
 * a beard, a pair of glasses or an outfit is put on, a plain grey model wearing it, so it can be seen
 * what it is. One small WebGL stage off the page draws them all, one or two a frame so the editor never
 * stalls, and keeps each picture once drawn: the same choice is never drawn twice.
 */

import { useEffect, useState } from 'react';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  DirectionalLight, HemisphereLight, NeutralToneMapping, PerspectiveCamera, PMREMGenerator, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import type { ManagerLook } from '../engine/world/world.ts';
import { DEFAULT_LOOK, figureLook, usualSize } from './coachLook.ts';
import type { Kit, Look } from './figure3d.ts';
import { arms, buildRig, REF_HEIGHT, shape, STAND, STILL } from './playerRig.ts';
import { personFor } from './volleyballPlayer3d.ts';

/** What the picture is of: the head from the front or three-quarters on, the eyes and brows or the
 *  mouth close up, the top half, the legs, the feet. */
export type ThumbShot = 'head' | 'hair' | 'brows' | 'mouth' | 'upper' | 'legs' | 'feet';

/** Where the camera looks (against the head, or from the floor), how wide, and how far he is turned. */
const SHOTS: Readonly<Record<ThumbShot, { z: number; head: boolean; fov: number; yaw: number }>> = {
  head: { z: 0.065, head: true, fov: 3.15, yaw: 0 },
  hair: { z: 0.09, head: true, fov: 3.1, yaw: 0.62 },
  brows: { z: 0.105, head: true, fov: 1.7, yaw: 0 },
  mouth: { z: 0.01, head: true, fov: 2.1, yaw: 0.25 },
  upper: { z: -0.27, head: true, fov: 8.8, yaw: 0.3 },
  legs: { z: 0.5, head: false, fov: 11.5, yaw: 0.3 },
  feet: { z: 0.07, head: false, fov: 3.2, yaw: 1.05 },
};

/** Greys for everything: skin, hair, the clothes, so only the shape of the thing shows. */
const GREY_KIT: Kit = { shirt: '#5c636d', shorts: '#c9cdd3', libero: '#5c636d' };
const GREY: Partial<ManagerLook> = {
  top: '#5c636d', shirt: '#e3e6ea', tie: null, trousers: '#3f444c', shoes: '#30343a',
  skinTone: '#a7adb6', hair: '#3c4048', eyeColour: '#363a40', browColour: null, facialHair: null,
  glasses: false, glassesStyle: 1, glassesColour: '#202328', cap: null, watch: null, lanyard: null, scarf: null,
  whistle: false, clipboard: false, legs: 'trousers', footwear: 'smart', beard: 0, moustache: 0, build: 1,
};

/** The grey model wearing `over`: a plain face, short hair, a polo, unless `over` says otherwise. */
export function greyLook(over: Partial<ManagerLook>, women: boolean): Look {
  return figureLook({ ...DEFAULT_LOOK, ...usualSize(women), ...GREY, outfit: 'polo', hairStyle: women ? 2 : 0, ...over }, GREY_KIT, women);
}

const SIZE = 176;
const STANDING = shape(STAND, { nod: 0.02, ...arms(0.06, 0.1, 0.2) });

interface Stage { renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera }
/** Made the first time a picture is wanted; null if there is no WebGL to be had. */
let stage: Stage | null | undefined;

function stageOf(): Stage | null {
  if (stage !== undefined) return stage;
  try {
    const renderer = new WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: true, preserveDrawingBuffer: true });
    // Not waiting on the driver's compile log: it stalls the page a third of a second at each new view.
    renderer.debug.checkShaderErrors = false;
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NeutralToneMapping;
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    scene.environmentRotation.set(Math.PI / 2, 0, 0);
    scene.environmentIntensity = 0.55;
    room.dispose();
    pmrem.dispose();
    const sky = new HemisphereLight('#eef2ff', '#4a4e58', 1);
    sky.position.set(0, 0, 1);
    const key = new DirectionalLight('#ffffff', 2.2);
    key.position.set(2, 4, 5);
    const rim = new DirectionalLight('#dbe6ff', 1.4);
    rim.position.set(-3, -4, 3);
    scene.add(sky, key, rim);
    const camera = new PerspectiveCamera(10, 1, 0.1, 50);
    camera.up.set(0, 0, 1);
    stage = { renderer, scene, camera };
  } catch {
    stage = null;
  }
  return stage;
}

/** Draw one picture: the figure on the stage, posed, the camera on the part, as a PNG data URL. */
function draw(look: Look, which: ThumbShot): string | null {
  const s = stageOf();
  if (s === null) return null;
  const shot = SHOTS[which];
  const figure = personFor(look);
  s.scene.add(figure.root);
  figure.pose({ x: 0, y: 0, lift: 0, yaw: shot.yaw, scale: 1.82 / REF_HEIGHT, rig: buildRig(STANDING, STILL), alpha: 1 });
  figure.root.updateMatrixWorld(true);
  const z = shot.z + (shot.head ? figure.head.getWorldPosition(new Vector3()).z : 0);
  s.camera.fov = shot.fov;
  s.camera.position.set(0, 5.6, z + 0.02);
  s.camera.lookAt(0, 0, z);
  s.camera.updateProjectionMatrix();
  s.renderer.render(s.scene, s.camera);
  const url = s.renderer.domElement.toDataURL('image/png');
  s.scene.remove(figure.root);
  figure.dispose();
  return url;
}

// ---- Drawn a few a frame, kept once drawn ------------------------------------------------------------

const done = new Map<string, string | null>();
const waiting = new Map<string, { look: Look; shot: ThumbShot; tell: Set<(url: string | null) => void> }>();
let running = false;

function work(): void {
  const start = performance.now();
  // As many as fit in a few milliseconds, never fewer than one.
  for (const [key, job] of waiting) {
    waiting.delete(key);
    let url: string | null = null;
    try {
      url = draw(job.look, job.shot);
    } catch {
      url = null;
    }
    done.set(key, url);
    job.tell.forEach((f) => f(url));
    if (performance.now() - start > 8) break;
  }
  if (waiting.size > 0) requestAnimationFrame(work);
  else running = false;
}

function want(key: string, look: Look, shot: ThumbShot, tell: (url: string | null) => void): () => void {
  let job = waiting.get(key);
  if (job === undefined) {
    job = { look, shot, tell: new Set() };
    waiting.set(key, job);
  }
  job.tell.add(tell);
  if (!running) {
    running = true;
    requestAnimationFrame(work);
  }
  const mine = job;
  return () => {
    mine.tell.delete(tell);
    // Nobody waiting for it any more (the part was left): not drawn after all.
    if (mine.tell.size === 0 && waiting.get(key) === mine) waiting.delete(key);
  };
}

/** The picture of `look` for `shot`: null until it is drawn (or if it cannot be), then its data URL. */
export function useThumb(look: Look, shot: ThumbShot): string | null {
  const key = `${shot}:${JSON.stringify(look)}`;
  const [url, setUrl] = useState<string | null>(() => done.get(key) ?? null);
  useEffect(() => {
    if (done.has(key)) {
      setUrl(done.get(key)!);
      return undefined;
    }
    setUrl(null);
    return want(key, look, shot, setUrl);
  }, [key]);
  return url;
}
