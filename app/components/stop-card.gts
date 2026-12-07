import type { TOC } from '@ember/component/template-only';
import type { StopCard as Stop } from 'worldcoffeetour/types';
import Crema from './crema';
import { stampDate, upper, join } from 'worldcoffeetour/utils/format';

const eq = (a: unknown, b: unknown) => a === b;

/** One stop on the home page: the photo, the rating chip, the name, the city and the date. */
const StopCard: TOC<{ Args: { stop: Stop } }> = <template>
  <a class="stop reveal" href="/coffee/{{@stop.slug}}/">
    <div class="photo">
      {{#if @stop.photo}}<img
          src={{@stop.photo}}
          alt=""
          loading="lazy"
          decoding="async"
        />{{/if}}
    </div>
    {{#if @stop.rating}}
      <span class="chip"><Crema @rating={{@stop.rating}} />{{#if
          (eq @stop.rating "5+")
        }}<span class="crema-label">5+</span>{{/if}}</span>
    {{/if}}
    <div class="cap">
      <h4>{{@stop.title}}</h4>
      <small>{{join (upper @stop.city) (stampDate @stop.visitedOn)}}</small>
    </div>
  </a>
</template>;

export default StopCard;
