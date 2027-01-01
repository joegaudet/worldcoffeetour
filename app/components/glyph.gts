import type { TOC } from '@ember/component/template-only';

/** The shapes, in the form of lucide (24 px grid, ISC licence). */
const SHAPES = {
  search: 'm21 21-4.3-4.3M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4',
  moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
  cup: 'M10 2v2M14 2v2M6 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1',
};
const shapeOf = (name: keyof typeof SHAPES) => SHAPES[name];

/** An icon of the reader pages. It is the same on each device: an emoji or a symbol is not. */
const Glyph: TOC<{
  Args: { name: keyof typeof SHAPES };
  Element: SVGSVGElement;
}> = <template>
  <svg class="glyph" viewBox="0 0 24 24" aria-hidden="true" ...attributes><path
      d={{shapeOf @name}}
    /></svg>
</template>;

export default Glyph;
