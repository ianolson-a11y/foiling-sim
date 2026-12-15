import { useState } from 'react';
import type { RaceSetup } from '../sim/race';
import { Setup } from './Setup';
import { GameView } from './GameView';

export function App() {
  const [setup, setSetup] = useState<RaceSetup | null>(null);
  return setup ? <GameView setup={setup} onExit={() => setSetup(null)} /> : <Setup onStart={setSetup} />;
}
