import type { TOC } from '@ember/component/template-only';
import { Icon } from '@ember-joinery/ember';
import type { ButtonIcons } from '@ember-formwright/ember';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Undo2,
  X,
} from './icons';

type IconComponent = TOC<{ Element: SVGSVGElement }>;

// Formwright gives each icon `class="fw-icon"` and `aria-hidden`; the test id names its role.
const Submit: IconComponent = <template>
  <Icon @icon={{Save}} data-testid="form-icon-submit" ...attributes />
</template>;
const Reset: IconComponent = <template>
  <Icon @icon={{Undo2}} data-testid="form-icon-reset" ...attributes />
</template>;
const Commit: IconComponent = <template>
  <Icon @icon={{Check}} data-testid="form-icon-commit" ...attributes />
</template>;
const Cancel: IconComponent = <template>
  <Icon @icon={{X}} data-testid="form-icon-cancel" ...attributes />
</template>;
const Add: IconComponent = <template>
  <Icon @icon={{Plus}} data-testid="form-icon-add" ...attributes />
</template>;
const Remove: IconComponent = <template>
  <Icon @icon={{Trash2}} data-testid="form-icon-remove" ...attributes />
</template>;
const Up: IconComponent = <template>
  <Icon @icon={{ArrowUp}} data-testid="form-icon-up" ...attributes />
</template>;
const Down: IconComponent = <template>
  <Icon @icon={{ArrowDown}} data-testid="form-icon-down" ...attributes />
</template>;
const Retry: IconComponent = <template>
  <Icon @icon={{RefreshCw}} data-testid="form-icon-retry" ...attributes />
</template>;

/** The icons of Formwright's buttons in the studio, the same set as the studio's own buttons. */
export const STUDIO_FORM_ICONS: ButtonIcons = {
  submit: Submit,
  reset: Reset,
  commit: Commit,
  cancel: Cancel,
  'list-add': Add,
  'list-remove': Remove,
  'list-up': Up,
  'list-down': Down,
  'file-remove': Remove,
  'file-retry': Retry,
};
