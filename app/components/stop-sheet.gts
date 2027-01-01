import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { service } from '@ember/service';
import { hash } from '@ember/helper';
import { LinkTo } from '@ember/routing';
import { modifier } from 'ember-modifier';
import { pageTitle } from 'ember-page-title';
import { commandContext } from '@scribe-ts/palette';
import type StageService from 'worldcoffeetour/services/stage';
import type SearchService from 'worldcoffeetour/services/search';
import type TourService from 'worldcoffeetour/services/tour';
import type { Stop } from 'worldcoffeetour/utils/tour';
import { cupsOf, stampDate, STACKED } from 'worldcoffeetour/utils/format';
import { htmlSafe } from '@ember/template';
import Crema from './crema';
import StopComments from './stop-comments';

/**
 * One stop: the globe dives to street level behind a sheet with the photos, the story, the
 * facts, "More like this" (Scribe) and the comments. The back link returns to this stop on the
 * globe (?at=).
 */
const trustedHtml = (html: string) => htmlSafe(html);

export default class StopSheet extends Component<{ Args: { stop: Stop } }> {
  @service declare stage: StageService;
  @service declare search: SearchService;
  @service declare tour: TourService;
  @tracked related: Stop[] = [];

  dive = modifier((sheet: HTMLElement, [stop]: [Stop]) => {
    const { stage } = this;
    stage.current = stop.slug;
    stage.place = { regionId: stop.regionId, cityId: stop.cityId };
    const mobile = matchMedia(STACKED).matches;
    // The map's free space is what the sheet leaves (its layout box: the slide-in is a transform).
    const padding = mobile
      ? {
          top: 40,
          bottom: Math.max(0, innerHeight - sheet.offsetTop),
          left: 0,
          right: 0,
        }
      : { top: 0, bottom: 0, left: 0, right: sheet.offsetWidth };
    stage.go({
      center: [stop.lng, stop.lat],
      zoom: 16,
      pitch: 60,
      bearing: 30,
      padding,
      duration: 2400,
    });
    document.body.classList.add('has-sheet');
    // From a rolodex card: the sheet is the back of the card, and turns in (the page turn).
    if (stage.turn) {
      stage.turn = false;
      sheet.classList.add('turn-in');
    }
    sheet.scrollTop = 0;
    void this.search.related(stop).then((stops) => (this.related = stops));
    return () => document.body.classList.remove('has-sheet');
  });

  get hasMedia(): boolean {
    const { photos, videos } = this.args.stop;
    return photos.length > 0 || Boolean(videos?.length);
  }

  altOf = (index: number) => {
    const { title, photos } = this.args.stop;
    return `${title}, photo ${index + 1} of ${photos.length}`;
  };

  get trip() {
    return (
      this.tour.tour.trips.find((t) => t.id === this.args.stop.tripId) ?? null
    );
  }

  <template>
    {{pageTitle @stop.title}}
    <article
      class="stop-sheet"
      aria-labelledby="stop-title"
      {{this.dive @stop}}
      {{commandContext stop=@stop.slug}}
    >
      <div class="sheet-inner">
        <LinkTo @route="index" @query={{hash at=@stop.slug}} class="btn small">←
          Back to the globe</LinkTo>
        {{#if this.hasMedia}}
          <div class="sheet-photos" role="group" aria-label="Photos">
            {{#each @stop.photos as |src i|}}<img
                src={{src}}
                alt={{this.altOf i}}
                loading="lazy"
                decoding="async"
              />{{/each}}
            {{! The clips start muted, as in the Instagram feed: they are the room, not speech. }}
            {{#each @stop.videos as |clip|}}<video
                src={{clip.src}}
                poster={{clip.poster}}
                controls
                muted
                playsinline
                preload="none"
              ></video>{{/each}}
          </div>
        {{/if}}
        <span class="kicker">{{@stop.city}},
          {{@stop.country}}
          ·
          {{stampDate @stop.visited}}</span>
        <h1 class="display" id="stop-title">{{@stop.title}}</h1>
        {{#if @stop.rating}}<p class="sheet-rating"><Crema
              @rating={{@stop.rating}}
            />
            <span class="mono">{{cupsOf @stop.rating}}</span></p>{{/if}}
        {{#if @stop.storyHtml}}
          {{! HTML from server/data.ts: micromark escapes raw HTML and unsafe links. }}
          <div class="sheet-story sheet-story-long">{{trustedHtml
              @stop.storyHtml
            }}</div>
        {{else}}
          <p class="sheet-story">{{@stop.caption}}</p>
        {{/if}}
        {{#if @stop.ig}}<p><a
              class="small-link mono"
              href={{@stop.ig}}
              target="_blank"
              rel="noopener noreferrer"
            >See the post on Instagram ↗</a></p>{{/if}}
        <dl class="facts tile">
          <dt>Where</dt><dd><LinkTo
              @route="city"
              @model={{@stop.cityId}}
            >{{@stop.city}}</LinkTo>,
            {{@stop.country}}</dd>
          <dt>Region</dt><dd><LinkTo
              @route="region"
              @model={{@stop.regionId}}
            >{{@stop.continent}}</LinkTo></dd>
          {{#if this.trip}}<dt>Trip</dt><dd><LinkTo
                @route="trip"
                @model={{this.trip.id}}
              >{{this.trip.name}} · {{this.trip.when}}</LinkTo></dd>{{/if}}
        </dl>
        {{#if this.related.length}}
          <section class="related" aria-labelledby="related-h">
            <h2 class="display" id="related-h">More like this</h2>
            <p class="muted mono related-by">Suggested by Scribe</p>
            <div class="related-rail">
              {{#each this.related as |s|}}
                <LinkTo @route="coffee" @model={{s.slug}} class="related-card">
                  <span class="related-photo">{{#each
                      s.photos
                      as |src i|
                    }}{{#unless i}}<img
                          src={{src}}
                          alt=""
                          loading="lazy"
                        />{{/unless}}{{/each}}</span>
                  <b>{{s.title}}</b><span class="mono muted">{{s.city}}</span>
                </LinkTo>
              {{/each}}
            </div>
          </section>
        {{/if}}
        <StopComments @stop={{@stop}} />
      </div>
    </article>
  </template>
}
