import '../../styles/a11y.css';
import type { CommandDef } from '../../commands/registry';
import type { RenderDisplay } from '../types';
import type { CanvasView } from '../view';
import { a11yCommandDefs } from './commands';
import { installA11yKeys, mountCanvasA11y, type CanvasA11y } from './controller';
import { initPalette, watchPalette } from './palette';

export { installA11yKeys } from './controller';
export { describeStructure } from './commands';
export { applyPalette, elementPalette, initPalette } from './palette';

export interface A11yDeps {
  display: () => RenderDisplay;
  homeOpen: () => boolean;
}

export interface MountedA11y {
  a11y: CanvasA11y;
  commands: CommandDef[];
  destroy(): void;
}

export function prepareA11y(): void {
  initPalette();
  installA11yKeys();
}

export function mountA11y(view: CanvasView, deps: A11yDeps): MountedA11y {
  prepareA11y();
  const a11y = mountCanvasA11y(view);
  const off = watchPalette(view, deps.display);
  return {
    a11y,
    commands: a11yCommandDefs({ a11y, homeOpen: deps.homeOpen }),
    destroy() { off(); a11y.destroy(); },
  };
}
