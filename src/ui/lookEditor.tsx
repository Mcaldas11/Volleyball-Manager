/**
 * Making the manager, as Football Manager makes its own: the coach standing in 3D on the left — to
 * be turned round, the camera closing in on whatever is being changed — and on the right the parts
 * of him, one at a time: his body (height, weight, build, skin), his face (its shape, eyes, brows,
 * nose, mouth, ears), his hair and facial hair, his clothes (top, legs, shoes), and the things he can
 * put on or take off (glasses, a cap, a watch, a lanyard, a whistle, a clipboard, a scarf). Used when
 * a career begins, from the profile on the menu, and from his career page later.
 */

import { useRef, useState, type CSSProperties, type JSX, type ReactNode, type Ref, type RefObject } from 'react';
import type { ManagerLook } from '../engine/world/world.ts';
import { CoachPreview, type CoachPreviewHandle, type PreviewFocus } from './coachPreview.tsx';
import {
  ACCESSORY_COLOURS, BEARDS, BROWS, BUILDS, CLOTH_COLOURS, DEFAULT_LOOK, dressFor, EYE_COLOURS, FACE_SHAPES, figureLook,
  FRAME_COLOURS, fullLook, GLASSES, HAIR_COLOURS, HAIR_STYLES, MOUSTACHES, OUTFITS, randomLook, SHIRT_COLOURS, SHOE_COLOURS,
  SKIN_TONES, TIE_COLOURS, usualSize, WATCHES, type FullLook,
} from './coachLook.ts';
import type { Kit, Look } from './figure3d.ts';
import { Icon, type IconName } from './icons.tsx';
import { greyLook, useThumb, type ThumbShot } from './lookThumbs.ts';

/** Before a club is picked, 'club' colours are shown as a club's might be. */
const SAMPLE_KIT: Kit = { shirt: '#2a5bb8', shorts: '#f2f3f5', libero: '#d7a73f' };

// ---- The pieces every part is made of ------------------------------------------------------------

function Swatches({ value, options, onChange, club, none, titles }: {
  value: string | null;
  options: readonly string[];
  onChange: (v: string | null) => void;
  /** Offer the club's own colours. */
  club?: boolean;
  /** Offer none at all — no tie, the hair's own colour. */
  none?: string;
  titles?: readonly string[];
}): JSX.Element {
  return (
    <div className="look-swatches">
      {none !== undefined && (
        <button type="button" className={`look-swatch none${value === null ? ' on' : ''}`} title={none} onClick={() => onChange(null)}>
          <Icon name="close" size={12} />
        </button>
      )}
      {club === true && (
        <button type="button" className={`look-swatch club${value === 'club' ? ' on' : ''}`} title="The club's colours" onClick={() => onChange('club')}>
          Club
        </button>
      )}
      {options.map((c, i) => (
        <button key={c} type="button" className={`look-swatch${value === c ? ' on' : ''}`} style={{ background: c }} title={titles?.[i] ?? c} onClick={() => onChange(c)} />
      ))}
    </div>
  );
}

/** A row: what it is, and the control for it. */
function Row({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }): JSX.Element {
  return (
    <div className={`look-row${wide === true ? ' wide' : ''}`}>
      <span className="look-label">{label}</span>
      {children}
    </div>
  );
}

/** A slider from one end to the other, -1 to 1 about the middle; double-click puts it back. */
function Slider({ label, left, right, value, onChange }: {
  label: string;
  left: string;
  right: string;
  value: number;
  onChange: (v: number) => void;
}): JSX.Element {
  return (
    <div className="look-slider">
      <div className="look-slider-head">
        <span className="look-label">{label}</span>
        {Math.abs(value) > 0.001 && (
          <button type="button" className="look-reset" title="Back to the middle" onClick={() => onChange(0)}><Icon name="close" size={10} /></button>
        )}
      </div>
      <input type="range" min={-1} max={1} step={0.05} value={value} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))} onDoubleClick={() => onChange(0)}
        style={{ '--fill': `${((value + 1) / 2) * 100}%` } as CSSProperties} />
      <div className="look-slider-ends faint"><span>{left}</span><span>{right}</span></div>
    </div>
  );
}

/** A slider in real units: a height, a weight. */
function Measure({ label, value, min, max, show, onChange, ends }: {
  label: string;
  value: number;
  min: number;
  max: number;
  show: (v: number) => ReactNode;
  onChange: (v: number) => void;
  ends: [string, string];
}): JSX.Element {
  return (
    <div className="look-slider look-measure">
      <div className="look-slider-head">
        <span className="look-label">{label}</span>
        <b className="look-measure-value">{show(value)}</b>
      </div>
      <input type="range" min={min} max={max} step={1} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties} />
      <div className="look-slider-ends faint"><span>{ends[0]}</span><span>{ends[1]}</span></div>
    </div>
  );
}

/** A choice's picture: the grey model wearing it, a soft blank until it is drawn. */
function Thumb({ look, shot }: { look: Look; shot: ThumbShot }): JSX.Element {
  const url = useThumb(look, shot);
  return url === null ? <span className="look-thumb loading" /> : <img className="look-thumb" src={url} alt="" draggable={false} />;
}

/** What a choice looks like, for its picture. */
type Picture = { over: Partial<ManagerLook>; shot: ThumbShot };

/** Tiles to pick one of: styles, shapes, outfits; with `picture`, each shows the grey model wearing it. */
function Choices<T extends string | number>({ value, options, onChange, columns = 3, picture, women = false }: {
  value: T;
  options: ReadonlyArray<readonly [T, string, string?]>;
  onChange: (v: T) => void;
  columns?: number;
  picture?: (v: T) => Picture;
  women?: boolean;
}): JSX.Element {
  return (
    <div className={`look-choices${picture ? ' pictured' : ''}`} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {options.map(([v, name, hint]) => {
        const p = picture?.(v);
        return (
          <button key={String(v)} type="button" className={`look-choice${p ? ' thumb' : ''}${v === value ? ' on' : ''}`} onClick={() => onChange(v)} title={hint}>
            {p && <Thumb look={greyLook(p.over, women)} shot={p.shot} />}
            <b>{name}</b>
            {hint !== undefined && <small>{hint}</small>}
          </button>
        );
      })}
    </div>
  );
}

/** Wearing it or not: the button to put it on or take it off. */
function Wear({ on, onChange, what }: { on: boolean; onChange: (on: boolean) => void; what: string }): JSX.Element {
  return (
    <div className="look-wear">
      <span className={`look-wear-state${on ? ' on' : ''}`}>{on ? `Wearing ${what}` : `No ${what}`}</span>
      <button type="button" className={on ? '' : 'primary'} onClick={() => onChange(!on)}>
        <Icon name={on ? 'close' : 'check'} size={13} /> {on ? 'Take off' : 'Put on'}
      </button>
    </div>
  );
}

// ---- The sections and their parts -----------------------------------------------------------------

type SectionId = 'body' | 'face' | 'hair' | 'clothing' | 'accessories';

interface Part {
  id: string;
  name: string;
  /** Where the camera goes for it. */
  focus: PreviewFocus;
  /** For a thing to put on: whether he has it on. */
  worn?: (l: FullLook) => boolean;
}

const SECTIONS: ReadonlyArray<{ id: SectionId; name: string; icon: IconName; parts: readonly Part[] }> = [
  {
    id: 'body', name: 'Body', icon: 'user', parts: [
      { id: 'size', name: 'Height & weight', focus: 'body' },
      { id: 'skin', name: 'Skin', focus: 'upper' },
    ],
  },
  {
    id: 'face', name: 'Face', icon: 'camera', parts: [
      { id: 'shape', name: 'Shape', focus: 'head' },
      { id: 'eyes', name: 'Eyes', focus: 'head' },
      { id: 'brows', name: 'Eyebrows', focus: 'head' },
      { id: 'nose', name: 'Nose', focus: 'head' },
      { id: 'mouth', name: 'Mouth', focus: 'head' },
      { id: 'ears', name: 'Ears', focus: 'head' },
    ],
  },
  {
    id: 'hair', name: 'Hair', icon: 'pencil', parts: [
      { id: 'style', name: 'Style', focus: 'head' },
      { id: 'colour', name: 'Colour', focus: 'head' },
      { id: 'beard', name: 'Beard', focus: 'head' },
      { id: 'moustache', name: 'Moustache', focus: 'head' },
    ],
  },
  {
    id: 'clothing', name: 'Clothing', icon: 'club', parts: [
      { id: 'top', name: 'Top', focus: 'upper' },
      { id: 'legs', name: 'Trousers', focus: 'legs' },
      { id: 'shoes', name: 'Shoes', focus: 'legs' },
    ],
  },
  {
    id: 'accessories', name: 'Accessories', icon: 'whistle', parts: [
      { id: 'glasses', name: 'Glasses', focus: 'head', worn: (l) => l.glasses },
      { id: 'cap', name: 'Cap', focus: 'head', worn: (l) => l.cap !== null },
      { id: 'watch', name: 'Watch', focus: 'body', worn: (l) => l.watch !== null },
      { id: 'lanyard', name: 'Lanyard', focus: 'upper', worn: (l) => l.lanyard !== null },
      { id: 'whistle', name: 'Whistle', focus: 'upper', worn: (l) => l.whistle },
      { id: 'clipboard', name: 'Clipboard', focus: 'body', worn: (l) => l.clipboard },
      { id: 'scarf', name: 'Scarf', focus: 'upper', worn: (l) => l.scarf !== null },
    ],
  },
];

const feet = (cm: number): string => {
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
};

/** How heavy he looks for his height. */
function sizeWord(l: FullLook): string {
  const bmi = l.weight / (l.height / 100) ** 2;
  return bmi < 19 ? 'Very slim' : bmi < 23 ? 'Lean' : bmi < 26.5 ? 'Average' : bmi < 30 ? 'Heavy' : 'Very heavy';
}

/** The controls for one part. */
function PartControls({ part, look, set, setMany, women }: {
  part: string;
  look: FullLook;
  set: <K extends keyof ManagerLook>(k: K, v: ManagerLook[K]) => void;
  setMany: (v: Partial<ManagerLook>) => void;
  women: boolean;
}): JSX.Element {
  const hairColour = (
    <Swatches value={look.facialHair} options={HAIR_COLOURS} none="The same as the hair" onChange={(v) => set('facialHair', v)} />
  );
  switch (part) {
    case 'size':
      return (
        <>
          <Measure label="Height" value={look.height} min={150} max={210} ends={['1.50 m', '2.10 m']} onChange={(v) => set('height', v)}
            show={(v) => <>{(v / 100).toFixed(2)} m <small className="faint">{feet(v)}</small></>} />
          <Measure label="Weight" value={look.weight} min={45} max={150} ends={['45 kg', '150 kg']} onChange={(v) => set('weight', v)}
            show={(v) => <>{v} kg <small className="faint">{Math.round(v * 2.2046)} lb · {sizeWord({ ...look, weight: v })}</small></>} />
          <Row label="Build" wide>
            <Choices value={look.build} columns={4} onChange={(v) => set('build', v)} women={women}
              picture={(v) => ({ over: { build: v, weight: [72, 80, 84, 92][v] * (women ? 0.8 : 1) }, shot: 'upper' })}
              options={BUILDS.map((b, i) => [i, b, ['Narrow, light', 'As most are', 'Broad, muscled', 'Thick-set'][i]] as const)} />
          </Row>
        </>
      );
    case 'skin':
      return (
        <Row label="Skin tone" wide>
          <Swatches value={look.skinTone} options={SKIN_TONES} onChange={(v) => setMany({ skinTone: v ?? SKIN_TONES[5] })} />
        </Row>
      );
    case 'shape':
      return (
        <>
          <Row label="Face shape" wide>
            <Choices value={look.faceShape} columns={5} onChange={(v) => set('faceShape', v)} women={women}
              picture={(v) => ({ over: { faceShape: v }, shot: 'head' })} options={FACE_SHAPES.map((f, i) => [i, f.name] as const)} />
          </Row>
          <Slider label="Width" left="Narrow" right="Wide" value={look.faceWidth} onChange={(v) => set('faceWidth', v)} />
          <Slider label="Jaw" left="Fine" right="Broad" value={look.jaw} onChange={(v) => set('jaw', v)} />
          <Slider label="Chin" left="Short" right="Long" value={look.chin} onChange={(v) => set('chin', v)} />
        </>
      );
    case 'eyes':
      return (
        <>
          <Row label="Colour" wide>
            <Swatches value={look.eyeColour} options={EYE_COLOURS.map(([c]) => c)} titles={EYE_COLOURS.map(([, n]) => n)} onChange={(v) => set('eyeColour', v ?? EYE_COLOURS[0][0])} />
          </Row>
          <Slider label="Size" left="Small" right="Large" value={look.eyeSize} onChange={(v) => set('eyeSize', v)} />
          <Slider label="Spacing" left="Close set" right="Wide set" value={look.eyeSpacing} onChange={(v) => set('eyeSpacing', v)} />
        </>
      );
    case 'brows':
      return (
        <>
          <Row label="Style" wide>
            <Choices value={look.brows} columns={6} onChange={(v) => set('brows', v)} women={women}
              picture={(v) => ({ over: { brows: v }, shot: 'brows' })} options={BROWS.map((b, i) => [i, b] as const)} />
          </Row>
          <Row label="Colour" wide>
            <Swatches value={look.browColour} options={HAIR_COLOURS} none="The same as the hair" onChange={(v) => set('browColour', v)} />
          </Row>
        </>
      );
    case 'nose':
      return (
        <>
          <Slider label="Width" left="Narrow" right="Wide" value={look.noseWidth} onChange={(v) => set('noseWidth', v)} />
          <Slider label="Length" left="Short" right="Long" value={look.noseLength} onChange={(v) => set('noseLength', v)} />
          <Slider label="Bridge" left="Flat" right="Prominent" value={look.noseBridge} onChange={(v) => set('noseBridge', v)} />
        </>
      );
    case 'mouth':
      return (
        <>
          <Slider label="Width" left="Narrow" right="Wide" value={look.mouthWidth} onChange={(v) => set('mouthWidth', v)} />
          <Slider label="Lips" left="Thin" right="Full" value={look.lips} onChange={(v) => set('lips', v)} />
        </>
      );
    case 'ears':
      return (
        <>
          <Slider label="Size" left="Small" right="Large" value={look.earSize} onChange={(v) => set('earSize', v)} />
          <Slider label="Stick out" left="Flat" right="Out" value={look.earsOut} onChange={(v) => set('earsOut', v)} />
        </>
      );
    case 'style':
      return (
        <Row label="Hair style" wide>
          <Choices value={look.hairStyle} columns={women ? 4 : 6} onChange={(v) => set('hairStyle', v)} women={women}
            picture={(v) => ({ over: { hairStyle: v }, shot: 'hair' })}
            options={HAIR_STYLES[women ? 'women' : 'men'].map((h, i) => [i, h] as const)} />
        </Row>
      );
    case 'colour':
      return (
        <Row label="Hair colour" wide>
          <Swatches value={look.hair} options={HAIR_COLOURS} onChange={(v) => set('hair', v ?? HAIR_COLOURS[2])} />
        </Row>
      );
    case 'beard':
      return women ? <p className="look-empty faint">No beard to choose.</p> : (
        <>
          <Row label="Beard" wide>
            <Choices value={look.beard} columns={4} onChange={(v) => set('beard', v)}
              picture={(v) => ({ over: { beard: v }, shot: 'head' })} options={BEARDS.map((b, i) => [i, b] as const)} />
          </Row>
          <Row label="Colour" wide>{hairColour}</Row>
        </>
      );
    case 'moustache':
      return women ? <p className="look-empty faint">No moustache to choose.</p> : (
        <>
          <Row label="Moustache" wide>
            <Choices value={look.moustache} columns={5} onChange={(v) => set('moustache', v)}
              picture={(v) => ({ over: { moustache: v }, shot: 'mouth' })} options={MOUSTACHES.map((b, i) => [i, b] as const)} />
          </Row>
          <Row label="Colour" wide>{hairColour}</Row>
        </>
      );
    case 'top': {
      const smart = look.outfit === 'suit' || look.outfit === 'shirt' || look.outfit === 'jumper';
      const topName = look.outfit === 'suit' ? 'Jacket' : look.outfit === 'kit' ? 'Shirt' : 'Top';
      return (
        <>
          <Choices value={look.outfit} columns={4} onChange={(v) => setMany(dressFor(look, v))} women={women}
            picture={(v) => ({ over: { outfit: v, tie: v === 'suit' || v === 'shirt' || v === 'jumper' ? '#4a4f57' : null }, shot: 'upper' })} options={OUTFITS.map((o) => [o.id, o.name, o.hint] as const)} />
          {look.outfit !== 'shirt' && <Row label={topName}><Swatches value={look.top} options={CLOTH_COLOURS} club onChange={(v) => set('top', v ?? 'club')} /></Row>}
          {smart && <Row label="Shirt"><Swatches value={look.shirt} options={SHIRT_COLOURS} onChange={(v) => set('shirt', v ?? SHIRT_COLOURS[0])} /></Row>}
          {smart && <Row label="Tie"><Swatches value={look.tie} options={TIE_COLOURS} none="No tie" onChange={(v) => set('tie', v)} /></Row>}
        </>
      );
    }
    case 'legs':
      return (
        <>
          <Row label="Wearing" wide>
            <Choices value={look.legs} columns={4} onChange={(v) => set('legs', v)} women={women}
              picture={(v) => ({ over: { legs: v }, shot: 'legs' })} options={[['trousers', 'Trousers', 'To the shoes'], ['shorts', 'Shorts', 'Above the knee']]} />
          </Row>
          <Row label="Colour"><Swatches value={look.trousers} options={CLOTH_COLOURS} onChange={(v) => set('trousers', v ?? CLOTH_COLOURS[0])} /></Row>
        </>
      );
    case 'shoes':
      return (
        <>
          <Row label="Shoes" wide>
            <Choices value={look.footwear} columns={4} onChange={(v) => set('footwear', v)} women={women}
              picture={(v) => ({ over: { footwear: v, shoes: v === 'trainers' ? '#e9ebee' : '#3e434a' }, shot: 'feet' })} options={[['smart', 'Smart shoes', 'Leather, laced'], ['trainers', 'Trainers', 'White soles']]} />
          </Row>
          <Row label="Colour"><Swatches value={look.shoes} options={SHOE_COLOURS} onChange={(v) => set('shoes', v ?? SHOE_COLOURS[0])} /></Row>
        </>
      );
    case 'glasses':
      return (
        <>
          <Wear what="glasses" on={look.glasses} onChange={(on) => set('glasses', on)} />
          <Row label="Style" wide>
            <Choices value={look.glasses ? look.glassesStyle : 0} columns={5} women={women}
              picture={(v) => ({ over: { glasses: v > 0, glassesStyle: Math.max(1, v) }, shot: 'head' })} onChange={(v) => setMany(v === 0 ? { glasses: false } : { glasses: true, glassesStyle: v })}
              options={GLASSES.map((g, i) => [i, g] as const)} />
          </Row>
          <Row label="Frames"><Swatches value={look.glassesColour} options={FRAME_COLOURS} onChange={(v) => setMany({ glasses: true, glassesColour: v ?? FRAME_COLOURS[0] })} /></Row>
        </>
      );
    case 'cap':
      return (
        <>
          <Wear what="cap" on={look.cap !== null} onChange={(on) => set('cap', on ? 'club' : null)} />
          <Row label="Colour"><Swatches value={look.cap} options={CLOTH_COLOURS} club onChange={(v) => set('cap', v ?? 'club')} /></Row>
        </>
      );
    case 'watch':
      return (
        <>
          <Wear what="watch" on={look.watch !== null} onChange={(on) => set('watch', on ? WATCHES[0][0] : null)} />
          <Row label="Watch" wide>
            <Choices value={look.watch ?? ''} columns={4} onChange={(v) => set('watch', v)} options={WATCHES.map(([c, n]) => [c, n] as const)} />
          </Row>
        </>
      );
    case 'lanyard':
      return (
        <>
          <Wear what="lanyard" on={look.lanyard !== null} onChange={(on) => set('lanyard', on ? 'club' : null)} />
          <Row label="Strap"><Swatches value={look.lanyard} options={ACCESSORY_COLOURS} club onChange={(v) => set('lanyard', v ?? 'club')} /></Row>
        </>
      );
    case 'whistle':
      return <Wear what="whistle" on={look.whistle} onChange={(on) => set('whistle', on)} />;
    case 'clipboard':
      return <Wear what="clipboard" on={look.clipboard} onChange={(on) => set('clipboard', on)} />;
    case 'scarf':
      return (
        <>
          <Wear what="scarf" on={look.scarf !== null} onChange={(on) => set('scarf', on ? 'club' : null)} />
          <Row label="Colour"><Swatches value={look.scarf} options={ACCESSORY_COLOURS} club onChange={(v) => set('scarf', v ?? 'club')} /></Row>
        </>
      );
    default:
      return <></>;
  }
}

/** The editor: the figure on the left, the parts of him on the right. `kit` for the club's colours, if there is a club. */
export function LookEditor({ look: raw, onChange, women, kit, previewRef }: {
  look: ManagerLook;
  onChange: (look: ManagerLook) => void;
  women: boolean;
  kit?: Kit;
  previewRef?: Ref<CoachPreviewHandle>;
}): JSX.Element {
  const look = fullLook(raw, women);
  // Each change made on top of the last, even two made before he is drawn again.
  const latest = useRef(look);
  latest.current = look;
  const setMany = (v: Partial<ManagerLook>): void => {
    latest.current = { ...latest.current, ...v } as FullLook;
    onChange(latest.current);
  };
  const set = <K extends keyof ManagerLook>(k: K, v: ManagerLook[K]): void => setMany({ [k]: v } as Partial<ManagerLook>);
  const [section, setSection] = useState<SectionId>('body');
  const [parts, setParts] = useState<Record<SectionId, string>>({ body: 'size', face: 'shape', hair: 'style', clothing: 'top', accessories: 'glasses' });
  const [camera, setCamera] = useState<PreviewFocus | null>(null);
  const [spinning, setSpinning] = useState(true);
  const own = useRef<CoachPreviewHandle>(null);
  const handle = (previewRef ?? own) as RefObject<CoachPreviewHandle>;
  const found = SECTIONS.find((s) => s.id === section)!;
  // No beard or moustache for a woman.
  const current = { ...found, parts: found.parts.filter((p) => !women || (p.id !== 'beard' && p.id !== 'moustache')) };
  const part = current.parts.find((p) => p.id === parts[section]) ?? current.parts[0];
  const focus = camera ?? part.focus;
  const choose = (s: SectionId, p?: string): void => {
    setSection(s);
    if (p !== undefined) setParts((all) => ({ ...all, [s]: p }));
    // A new part: the camera goes where it is.
    setCamera(null);
  };
  const turn = (by: number | 'front' | 'side'): void => {
    handle.current?.turn(by);
    setSpinning(false);
  };
  const size = usualSize(women);
  return (
    <div className="look-editor">
      <section className="look-stage">
        <CoachPreview ref={handle} look={figureLook(look, kit ?? SAMPLE_KIT, women)} focus={focus} turning={spinning} onTurnedByHand={() => setSpinning(false)} />
        <div className="look-stage-tags">
          <span><b>{(look.height / 100).toFixed(2)} m</b></span>
          <span><b>{look.weight} kg</b></span>
          <span>{BUILDS[look.build]}</span>
        </div>
        <div className="look-stage-cams" role="group" aria-label="Camera">
          {([['body', 'Full body'], ['upper', 'Upper body'], ['head', 'Face'], ['legs', 'Legs']] as const).map(([f, name]) => (
            <button key={f} type="button" className={focus === f ? 'on' : ''} onClick={() => setCamera(f)}>{name}</button>
          ))}
        </div>
        <div className="look-stage-turn" role="group" aria-label="Turn">
          <button type="button" className="icon-btn" title="Turn left" onClick={() => turn(-Math.PI / 4)}><Icon name="chevronLeft" size={16} /></button>
          <button type="button" title="Face the front" onClick={() => turn('front')}>Front</button>
          <button type="button" className="icon-btn" title={spinning ? 'Stop turning' : 'Keep turning'} onClick={() => setSpinning((v) => !v)}>
            <Icon name={spinning ? 'pause' : 'play'} size={14} />
          </button>
          <button type="button" title="Turn to the side" onClick={() => turn('side')}>Side</button>
          <button type="button" className="icon-btn" title="Turn right" onClick={() => turn(Math.PI / 4)}><Icon name="chevronRight" size={16} /></button>
        </div>
        <span className="look-hint faint">Drag to turn</span>
      </section>
      <section className="look-panel">
        <nav className="look-tabs" role="tablist">
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === section} className={s.id === section ? 'on' : ''} onClick={() => choose(s.id)}>
              <Icon name={s.icon} size={15} />
              <span>{s.name}</span>
            </button>
          ))}
        </nav>
        <div className="look-parts" role="tablist">
          {current.parts.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={p.id === part.id} className={p.id === part.id ? 'on' : ''} onClick={() => choose(section, p.id)}>
              {p.worn !== undefined && <i className={`look-worn${p.worn(look) ? ' on' : ''}`} />}
              {p.name}
            </button>
          ))}
        </div>
        <div className="look-part" key={`${section}.${part.id}`}>
          <h4 className="look-part-title">{current.name}<span> / {part.name}</span></h4>
          <PartControls part={part.id} look={look} set={set} setMany={setMany} women={women} />
        </div>
        <footer className="look-panel-foot">
          <button type="button" className="sm" onClick={() => onChange(randomLook(women))}><Icon name="star" size={12} /> Surprise me</button>
          <button type="button" className="sm" onClick={() => onChange({ ...DEFAULT_LOOK, ...size })}>Start again</button>
        </footer>
      </section>
    </div>
  );
}

/** From his profile: change his look, and his portrait with it. */
export function EditLookDialog({ initial, women, kit, onSave, onClose }: {
  initial: ManagerLook | undefined;
  women: boolean;
  kit?: Kit;
  onSave: (look: ManagerLook, portrait: string | null) => void;
  onClose: () => void;
}): JSX.Element {
  const [look, setLook] = useState<ManagerLook>(initial ?? DEFAULT_LOOK);
  const preview = useRef<CoachPreviewHandle>(null);
  return (
    <div className="hol-overlay" onClick={onClose}>
      <div className="hol-card look-dialog" role="dialog" aria-label="Your look" onClick={(e) => e.stopPropagation()}>
        <header className="hol-top">
          <span className="hol-crumbs"><Icon name="user" size={12} /> <b>Your look</b></span>
          <button className="icon-btn" onClick={onClose} title="Close"><Icon name="close" size={16} /></button>
        </header>
        <LookEditor look={look} onChange={setLook} women={women} kit={kit} previewRef={preview} />
        <footer className="look-dialog-foot">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={() => onSave(look, preview.current?.portrait() ?? null)}><Icon name="check" size={14} /> Save</button>
        </footer>
      </div>
    </div>
  );
}
