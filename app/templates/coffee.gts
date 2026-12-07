import type { TOC } from '@ember/component/template-only';
import { pageTitle } from 'ember-page-title';
import type { StopPage } from 'worldcoffeetour/types';
import Crema from 'worldcoffeetour/components/crema';
import MapIsland from 'worldcoffeetour/components/map-island';
import { pinsOf } from 'worldcoffeetour/utils/map';
import {
  stampDate,
  upper,
  join,
  place,
  coords,
} from 'worldcoffeetour/utils/format';

<template>
  {{#if @model}}
    {{pageTitle @model.title}}
    <section class="phero">
      <div class="photo">{{#if @model.photo}}<img
            src={{@model.photo}}
            alt=""
          />{{/if}}</div>
      <div class="pmeta">
        <a href="/" class="back">← The Tour</a>
        <span class="kicker kicker-light">{{join
            @model.continent
            @model.country
          }}</span>
        <h1 class="display">{{@model.title}}</h1>
        <div class="row">
          {{#if @model.rating}}<Crema @rating={{@model.rating}} />{{/if}}
          <small class="mono">{{join
              (upper (place @model.neighbourhood @model.city))
              (coords @model.lat @model.lng)
              (stampDate @model.visitedOn)
            }}</small>
        </div>
      </div>
    </section>
    <div class="pgrid">
      <article class="story">
        {{#if @model.story.length}}
          {{#each @model.story as |para|}}<p>{{para}}</p>{{/each}}
        {{else}}
          <p class="drop">{{@model.caption}}</p>
        {{/if}}
        {{#if @model.igPermalink}}<p><a
              class="mono small-link"
              href={{@model.igPermalink}}
            >See the post on Instagram →</a></p>{{/if}}
      </article>
      <aside class="side">
        <div class="tile">
          <span class="kicker">The cafe</span>
          <dl class="facts">
            <dt>Where</dt><dd>{{place
                @model.neighbourhood
                @model.city
                @model.country
              }}</dd>
            {{#if @model.instagram}}<dt>Instagram</dt><dd
              >@{{@model.instagram}}</dd>{{/if}}
            {{#if @model.website}}<dt>Web</dt><dd><a
                  href={{@model.website}}
                >{{@model.website}}</a></dd>{{/if}}
          </dl>
          {{#let (pinsOf @model) as |pins|}}
            {{#if pins.length}}
              <MapIsland
                @pins={{pins}}
                @zoom={{15}}
                @label="Map of {{@model.title}}"
                class="tour-map-small"
              />
            {{/if}}
          {{/let}}
        </div>
      </aside>
    </div>
    {{#if @model.photos.length}}
      <section class="gallery">
        {{#each @model.photos as |src|}}<img
            src={{src}}
            alt=""
            loading="lazy"
            decoding="async"
          />{{/each}}
      </section>
    {{/if}}
  {{else}}
    {{pageTitle "Not found"}}
    <div class="card empty"><b class="display">This stop is not on the tour.</b><a
        class="btn"
        href="/"
      >Back to the tour</a></div>
  {{/if}}
</template> satisfies TOC<{ Args: { model: StopPage | null } }>;
