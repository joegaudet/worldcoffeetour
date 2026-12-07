import type { TOC } from '@ember/component/template-only';
import type { HomeModel } from 'worldcoffeetour/routes/index';
import StopCard from 'worldcoffeetour/components/stop-card';
import Crema from 'worldcoffeetour/components/crema';
import MapIsland from 'worldcoffeetour/components/map-island';
import { stampDate, upper, join, place } from 'worldcoffeetour/utils/format';

<template>
  {{#if @model.latest}}
    <section class="bento">
      <a
        class="hero stop"
        href="/coffee/{{@model.latest.slug}}/"
        aria-label="Latest stop: {{@model.latest.title}}"
      >
        <div class="photo">{{#if @model.latest.photo}}<img
              src={{@model.latest.photo}}
              alt=""
            />{{/if}}</div>
        {{#if @model.latest.rating}}<span class="chip"><Crema
              @rating={{@model.latest.rating}}
            /></span>{{/if}}
        <div class="cap">
          <span class="kicker kicker-light">Latest stop · No.
            {{@model.total}}</span>
          <h1 class="display hero-title">{{@model.latest.title}}</h1>
          <small>{{join
              (upper (place @model.latest.city @model.latest.country))
              (stampDate @model.latest.visitedOn)
            }}</small>
        </div>
      </a>
      <div class="tile">
        <span class="kicker">The tour so far</span>
        <b class="display">{{@model.total}} stops</b>
        <small class="mono muted">in
          {{@model.cities.length}}
          cities, since 2015</small>
      </div>
      <div class="tile">
        <span class="kicker">The rating</span>
        <p class="muted scale">One to five cups. A
          <b>5+</b>
          is a cafe I would fly back for.</p>
        <span><Crema @rating="5+" /><span class="crema-label">5+</span></span>
      </div>
    </section>
  {{/if}}

  {{#if @model.pins.length}}
    <section class="map-section" aria-labelledby="map-title">
      <div class="city-head">
        <span class="kicker">Every stop</span>
        <h2 class="display" id="map-title">On the map</h2>
      </div>
      <MapIsland @pins={{@model.pins}} @label="Map of every stop on the tour" />
    </section>
  {{/if}}

  {{#each @model.cities as |group|}}
    <section class="city">
      <div class="city-head">
        <span class="kicker">{{join group.continent group.country}}</span>
        <h2 class="display">{{group.city}}
          <sup class="mono muted">{{group.count}}</sup></h2>
      </div>
      <div class="rail">
        {{#each group.stops as |stop|}}<StopCard @stop={{stop}} />{{/each}}
      </div>
    </section>
  {{else}}
    <p class="muted">No stops yet.</p>
  {{/each}}
</template> satisfies TOC<{ Args: { model: HomeModel } }>;
