/*
 * Volleyball Manager on Android: the computer version's game (src/, copied in by npm run sync), with
 * the phone's own screen fitting (screen.ts) and layout (phone.css) in place of the computer's
 * window fitting.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/ui/App.tsx';
import '../src/ui/styles.css';
// The computer version's look, as its own entry (src/ui/main.tsx) loads it: without these the game is unstyled.
import '../src/ui/redesign.css';
import '../src/ui/redesign-fit.css';
import '../src/ui/mobile.css';
import '../src/ui/coachBackground.css';
import './phone.css';
import { startLanguage } from '../src/ui/language.ts';
import { applyPreferences, loadPreferences } from '../src/ui/preferences.ts';
import { watchScreen } from './screen.ts';
import { watchRangeFill } from '../src/ui/rangeFill.ts';
import { keepTutorialOnScreen } from './keepTutorialOnScreen.ts';
import { watchBackButton } from './backButton.ts';

watchScreen();
keepTutorialOnScreen();
applyPreferences(loadPreferences());
startLanguage();
watchRangeFill();
watchBackButton();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
