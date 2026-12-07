import type { TOC } from '@ember/component/template-only';
import { LinkTo } from '@ember/routing';
import { get } from '@ember/helper';
import Crema from './crema';
import { stampDate } from 'worldcoffeetour/utils/format';
import type { Stop } from 'worldcoffeetour/utils/tour';

const plusOne = (n: number) => n + 1;

/** The stop in view: its photo, place and rating. It opens the stop. */
const NowCard: TOC<{ Args: { stop: Stop; index: number; total: number } }> =
  <template>
    <LinkTo
      @route="coffee"
      @model={{@stop.slug}}
      class="now-card"
      aria-label="Open {{@stop.title}}, {{@stop.city}}"
    >
      <span class="now-photo">{{#if @stop.photos.length}}<img
            src={{get @stop.photos 0}}
            alt=""
          />{{/if}}</span>
      <span class="now-text">
        <span class="kicker">{{plusOne @index}}
          of
          {{@total}}
          ·
          {{stampDate @stop.visited}}</span>
        <b>{{@stop.title}}</b>
        <span class="mono muted now-place">{{@stop.city}},
          {{@stop.country}}
          {{#if @stop.rating}}<Crema @rating={{@stop.rating}} />{{/if}}</span>
      </span>
    </LinkTo>
  </template>;

export default NowCard;
